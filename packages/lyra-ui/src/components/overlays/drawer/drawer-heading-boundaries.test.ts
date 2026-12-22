import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-drawer.js';
import '../../lr-icon-button.js';
import type { LyraDrawer } from './drawer.class.js';

function panelName(el: LyraDrawer): string {
  const panel = el.shadowRoot!.querySelector('[part~="panel"]')!;
  return panel.getAttribute('aria-label') ?? el.shadowRoot!
    .getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() ?? '';
}

it('refreshes a contained drawer referenced heading on opening, mutation and reconnect without acquiring modal ownership', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="position: relative; inline-size: 480px; block-size: 320px">
      <button data-outside>Outside action</button>
      <lr-drawer contained label="Fallback title" style="--lr-drawer-width: 200px; --lr-duration-base: 0ms">
        <h2 aria-labelledby="contained-heading-reference"><span id="contained-heading-reference">Initial heading</span></h2>
        <button>Inside action</button>
      </lr-drawer>
    </div>
  `);
  const el = wrapper.querySelector<LyraDrawer>('lr-drawer')!;
  const outside = wrapper.querySelector<HTMLButtonElement>('[data-outside]')!;
  const headingText = el.querySelector('span')!;
  const previousOverflow = document.documentElement.style.overflow;
  await focusByKeyboard(outside);
  try {
    await el.show();
    await waitUntil(() => panelName(el) === 'Initial heading', 'the first open resolves the referenced heading');
    expect(document.activeElement === outside).to.equal(true);
    expect(outside.inert).to.equal(false);
    expect(document.documentElement.style.overflow).to.equal(previousOverflow);
    expect(el.shadowRoot!.querySelector('[part~="panel"]')!.getAttribute('aria-modal')).not.to.equal('true');
    headingText.textContent = '  ';
    await waitUntil(() => panelName(el) === 'Fallback title', 'an empty referenced heading uses the visible fallback');
    headingText.textContent = 'Restored heading';
    await waitUntil(() => panelName(el) === 'Restored heading', 'restored reference text becomes the name');
    el.remove();
    headingText.textContent = 'After reconnect';
    wrapper.appendChild(el);
    await waitUntil(() => panelName(el) === 'After reconnect', 'reconnection reads the latest reference text');
    expect(el.open).to.equal(true);
    expect(document.activeElement === outside).to.equal(true);
    expect(outside.inert).to.equal(false);
    expect(document.documentElement.style.overflow).to.equal(previousOverflow);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.equal(true);
  } finally {
    await el.hide();
  }
});

it('wraps a long drawer heading beside the close button and scopes --lr-drawer-close-* tokens away from body buttons', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="position: relative; inline-size: 480px; block-size: 320px">
      <lr-drawer data-lr-theme-scope
        open
        contained
        label="Long workspace navigation and permissions drawer heading that must wrap cleanly"
        style="
          --lr-drawer-width: 240px;
          --lr-duration-base: 0ms;
          --lr-transition-fast: 0s;
          --lr-transition-interactive: none;
          --lr-dialog-close-color: rgb(1, 2, 3);
          --lr-drawer-close-color: rgb(12, 34, 56);
          --lr-drawer-close-hover-color: rgb(65, 43, 21);
          --lr-drawer-close-hover-bg: rgb(90, 80, 70);
        "
      >
        <lr-icon-button id="drawer-body-btn" label="Info"><span aria-hidden="true">i</span></lr-icon-button>
      </lr-drawer>
    </div>
  `);
  const el = wrapper.querySelector<LyraDrawer>('lr-drawer')!;
  await el.updateComplete;
  const heading = el.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
  const close = el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
  const closeNative = close.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;
  const bodyBtn = el.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('#drawer-body-btn')!;
  await bodyBtn.updateComplete;
  const bodyNative = bodyBtn.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;

  const headingRect = heading.getBoundingClientRect();
  const closeRect = close.getBoundingClientRect();
  const lineHeight = parseFloat(getComputedStyle(heading).lineHeight) || 20;
  expect(headingRect.height, 'long drawer heading wraps').to.be.greaterThan(lineHeight * 1.5);
  expect(closeRect.left, 'close button stays beside the heading').to.be.at.least(headingRect.right - 1);
  expect(closeRect.top, 'close button stays beside the heading on row 1, not below it').to.be.lessThan(headingRect.bottom);

  expect(getComputedStyle(closeNative).color, '--lr-drawer-close-color beats --lr-dialog-close-color').to.equal('rgb(12, 34, 56)');
  expect(getComputedStyle(bodyNative).color, 'body icon button is unaffected').to.not.equal('rgb(12, 34, 56)');

  try {
    await hoverUntilMatched(closeNative, 'drawer close button receives hover');
    await waitUntil(
      () => getComputedStyle(closeNative).color === 'rgb(65, 43, 21)' &&
        getComputedStyle(closeNative).backgroundColor === 'rgb(90, 80, 70)',
      'drawer close button applies hover tokens',
    );
    await resetMouse();
    await waitUntil(() => !closeNative.matches(':hover'), 'drawer close button leaves hover');
    el.style.removeProperty('--lr-drawer-close-color');
    expect(getComputedStyle(closeNative).color, 'falls back to --lr-dialog-close-color when unset').to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
    await el.hide();
  }
});
