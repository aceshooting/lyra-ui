import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-dialog.js';
import '../../lr-icon-button.js';
import type { LyraDialog } from './dialog.class.js';

const ANCESTOR_TOKENS =
  '--lr-icon-button-bg: rgb(1, 2, 3); --lr-icon-button-radius: 11px; --lr-icon-button-border: 2px solid rgb(9, 8, 7);';

function closeButton(el: LyraDialog): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
}

function nativeControl(el: LyraDialog): HTMLButtonElement {
  return closeButton(el).shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;
}

describe('lr-dialog: composed close lr-icon-button', () => {
  it('composes a real lr-icon-button as the close control', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Edit user" open>body</lr-dialog>`
    )) as LyraDialog;
    await el.updateComplete;
    expect(closeButton(el).localName).to.equal('lr-icon-button');
    expect(closeButton(el).getAttribute('exportparts')).to.contain('button:close-button-control');
    expect(closeButton(el).getAttribute('exportparts')).to.not.contain('button:close-button__control');
  });

  it('takes its paint from the shared --lr-icon-button-* contract on an ancestor', async () => {
    const host = await fixture(html`
      <div style=${ANCESTOR_TOKENS}>
        <lr-dialog label="Edit user" open>body</lr-dialog>
      </div>
    `);
    const el = host.querySelector<LyraDialog>('lr-dialog')!;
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

  it('inherits the composed control\'s non-zero paint transition, since dialog.styles.ts declares none of its own', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Edit user" open>body</lr-dialog>`
    )) as LyraDialog;
    await el.updateComplete;
    const computed = getComputedStyle(nativeControl(el));
    expect(computed.transitionDuration).to.not.equal('0s');
    expect(computed.transitionProperty).to.include('background-color');
  });

  it('closes on Enter from the actually focused control, with the close-button reason', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Edit user" open>body</lr-dialog>`
    )) as LyraDialog;
    await el.updateComplete;
    closeButton(el).focus();
    await el.updateComplete;
    expect(
      closeButton(el).shadowRoot!.activeElement === nativeControl(el),
      'focus landed on the composed native control'
    ).to.equal(true);
    const reasons: string[] = [];
    el.addEventListener('lr-request-close', (event) => {
      reasons.push((event as CustomEvent<{ source: string }>).detail.source);
    });
    const hidden = oneEvent(el, 'lr-hide');
    await sendKeys({ press: 'Enter' });
    const event = await hidden;
    // The detail carries the requesting ELEMENT; compare its part tokens, never the node itself.
    const source = (event as CustomEvent<{ source: Element }>).detail.source;
    expect(source.getAttribute('part')).to.equal('close-button close-button__base');
    expect(reasons).to.deep.equal(['close-button']);
    expect(el.open, 'the dialog closed').to.equal(false);
  });

  it('is accessible while open with the composed close control', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Edit user" open>body</lr-dialog>`
    )) as LyraDialog;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('wraps a long heading beside the close button on row 1 without pushing the close button onto a second line', async () => {
    const el = await fixture<LyraDialog>(html`
      <lr-dialog
        open
        label="Quarterly workspace audit settings and retention policy confirmation for enterprise accounts"
        style="--lr-dialog-width: 280px"
      >
        Body
      </lr-dialog>
    `);
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    const heading = el.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
    const close = closeButton(el);
    const panelRect = panel.getBoundingClientRect();
    const headingRect = heading.getBoundingClientRect();
    const closeRect = close.getBoundingClientRect();
    const lineHeight = parseFloat(getComputedStyle(heading).lineHeight) || 20;

    expect(headingRect.height, 'long heading wrapped onto multiple lines').to.be.greaterThan(lineHeight * 1.5);
    expect(closeRect.top, 'close button stays beside the heading on row 1, not below it').to.be.lessThan(headingRect.bottom);
    expect(closeRect.left, 'close button stays beside the heading, not below it').to.be.at.least(headingRect.right - 1);
    expect(closeRect.right, 'close button stays inside the panel').to.be.at.most(panelRect.right + 1);
    expect(headingRect.right, 'heading does not overflow past the panel').to.be.at.most(panelRect.right + 1);
  });

  it('styles the close button via --lr-dialog-close-* tokens without cascading into body icon buttons', async () => {
    const el = await fixture<LyraDialog>(html`
      <lr-dialog data-lr-theme-scope
        open
        label="Settings"
        style="
          --lr-transition-fast: 0s;
          --lr-dialog-close-color: rgb(11, 22, 33);
          --lr-dialog-close-hover-color: rgb(44, 55, 66);
          --lr-dialog-close-hover-bg: rgb(77, 88, 99);
        "
      >
        <lr-icon-button id="body-action" label="More"><span aria-hidden="true">+</span></lr-icon-button>
      </lr-dialog>
    `);
    await el.updateComplete;
    const closeNative = nativeControl(el);
    const bodyBtn = el.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('#body-action')!;
    await bodyBtn.updateComplete;
    const bodyNative = bodyBtn.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;

    expect(getComputedStyle(closeNative).color).to.equal('rgb(11, 22, 33)');
    expect(getComputedStyle(bodyNative).color).to.not.equal('rgb(11, 22, 33)');

    try {
      await hoverUntilMatched(closeNative, 'dialog close button receives hover');
      await waitUntil(
        () => getComputedStyle(closeNative).color === 'rgb(44, 55, 66)' &&
          getComputedStyle(closeNative).backgroundColor === 'rgb(77, 88, 99)',
        'dialog close button applies hover tokens',
      );
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => closeNative.matches(':active'));
        expect(getComputedStyle(closeNative).backgroundColor).to.not.equal('rgb(77, 88, 99)');
      } finally {
        // Move off the close button before releasing so the test does not trigger click/close.
        await sendMouse({ type: 'move', position: [0, 0] });
        await sendMouse({ type: 'up' });
      }
      await resetMouse();
      await hoverUntilMatched(bodyNative, 'body icon button receives hover');
      expect(getComputedStyle(bodyNative).color).to.not.equal('rgb(44, 55, 66)');
      expect(getComputedStyle(bodyNative).backgroundColor).to.not.equal('rgb(77, 88, 99)');
    } finally {
      await resetMouse();
    }
  });
});
