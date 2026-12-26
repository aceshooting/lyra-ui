import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-callout.js';
import type { LyraCallout } from './callout.class.js';

const ANCESTOR_TOKENS =
  '--lr-icon-button-bg: rgb(1, 2, 3); --lr-icon-button-radius: 11px; --lr-icon-button-border: 2px solid rgb(9, 8, 7);';

function closeButton(el: LyraCallout): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
}

function nativeControl(el: LyraCallout): HTMLButtonElement {
  return closeButton(el).shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;
}

describe('lr-callout: composed close lr-icon-button', () => {
  it('composes a real lr-icon-button as the close control', async () => {
    const el = (await fixture(
      html`<lr-callout closable>Message</lr-callout>`
    )) as LyraCallout;
    await el.updateComplete;
    expect(closeButton(el).localName).to.equal('lr-icon-button');
    expect(closeButton(el).getAttribute('exportparts')).to.contain('button:close-button-control');
    expect(closeButton(el).getAttribute('exportparts')).to.not.contain('button:close-button__control');
  });

  it('takes its paint from the shared --lr-icon-button-* contract on an ancestor', async () => {
    const host = await fixture(html`
      <div style=${ANCESTOR_TOKENS}>
        <lr-callout closable>Message</lr-callout>
      </div>
    `);
    const el = host.querySelector<LyraCallout>('lr-callout')!;
    await el.updateComplete;
    const style = getComputedStyle(nativeControl(el));
    expect(style.backgroundColor, 'the ancestor background token reaches the control').to.equal(
      'rgb(1, 2, 3)'
    );
    expect(style.borderTopLeftRadius, 'the ancestor radius token reaches the control').to.equal(
      '11px'
    );
    expect(style.borderTopWidth, 'the ancestor border token reaches the control').to.equal('2px');
  });

  it('keeps the callout-specific hover fill winning over lr-icon-button own default', async () => {
    const el = (await fixture(
      html`<lr-callout closable style="--lr-callout-close-hover-bg: rgb(4, 5, 6)"
        >Message</lr-callout
      >`
    )) as LyraCallout;
    await el.updateComplete;
    // Asserts the RENDERED hover fill of the real native control, not an intermediate custom
    // property: the callout hands its hook to the composed control through a private default
    // tier rather than by re-declaring the public token, so reading a token would only prove
    // wiring that no longer exists. The pointer is landed with hoverUntilMatched() and the paint
    // polled, because the fill transitions and a hover read straight after sendMouse is racy.
    const control = nativeControl(el);
    try {
      await hoverUntilMatched(control, 'the callout close control is hovered');
      await waitUntil(
        () => getComputedStyle(control).backgroundColor === 'rgb(4, 5, 6)',
        'the callout-specific hover fill never painted over lr-icon-button own default',
      );
    } finally {
      await resetMouse();
    }
  });

  it('inherits the composed control\'s non-zero paint transition, since callout.styles.ts declares none of its own', async () => {
    const el = (await fixture(
      html`<lr-callout closable>Message</lr-callout>`
    )) as LyraCallout;
    await el.updateComplete;
    const computed = getComputedStyle(nativeControl(el));
    expect(computed.transitionDuration).to.not.equal('0s');
    expect(computed.transitionProperty).to.include('background-color');
  });

  it('closes on Enter from the actually focused control', async () => {
    const el = (await fixture(
      html`<lr-callout closable>Message</lr-callout>`
    )) as LyraCallout;
    await el.updateComplete;
    closeButton(el).focus();
    await el.updateComplete;
    expect(
      closeButton(el).shadowRoot!.activeElement === nativeControl(el),
      'focus landed on the composed native control'
    ).to.equal(true);
    const closed = oneEvent(el, 'lr-close');
    await sendKeys({ press: 'Enter' });
    await closed;
    expect(el.open, 'the callout closed').to.equal(false);
  });

  it('omits the close control when closable is unset and unmounts it when cleared', async () => {
    const el = (await fixture(html`<lr-callout>Message</lr-callout>`)) as LyraCallout;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="close-button"]') === null).to.equal(true);
    el.closable = true;
    await el.updateComplete;
    expect(closeButton(el).localName).to.equal('lr-icon-button');
    el.closable = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="close-button"]') === null).to.equal(true);
  });

  it('is accessible with the composed close control', async () => {
    const el = (await fixture(
      html`<lr-callout closable>Message</lr-callout>`
    )) as LyraCallout;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

it('keeps a danger callout close hover independent of the brand fill', async () => {
  const el = await fixture<LyraCallout>(html`<lr-callout data-lr-theme-scope closable variant="danger" appearance="accent"
    style="--lr-color-brand-quiet:rgb(1, 222, 3);--lr-transition-fast:0ms">Message</lr-callout>`);
  const control = nativeControl(el);
  try {
    await hoverUntilMatched(control, 'danger callout close hovered');
    const paint = getComputedStyle(control).backgroundColor;
    expect(paint).to.not.equal('rgb(1, 222, 3)');
    expect(paint).to.not.equal('rgba(0, 0, 0, 0)');
  } finally {
    await resetMouse();
  }
});
