import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-dialog.js';
import '../../lr-input.js';
import '../../lr-drawer.js';
import '../../lr-select.js';
import type { LyraDialog } from '../../lr-dialog.js';
import { DialogTestShadowInput, animationDuration } from '../../../../test/dialog-fixtures.js';

// The tests below listen for removed events to prove that they are not sent.
expectDevWarning('lyra-retired:lr-dialog:event:lr-request-close');

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dialog', 'accessible-label');

customElements.define('dialog-test-shadow-input', DialogTestShadowInput);

describe('mapped dialog compatibility', () => {
  it('keeps accessible-only naming separate from the visible label', async () => {
    const el = (await fixture(
      html`<lr-dialog open label="Visible title" aria-label="Announced dialog">Body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    expect(el.shadowRoot!.querySelector('[part~="title"]')?.textContent).to.equal('Visible title');
    expect(panel.getAttribute('aria-label')).to.equal('Announced dialog');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('supports no-header and without-close for the default close affordance', async () => {
    const noHeader = (await fixture(
      html`<lr-dialog open label="Title" no-header>Body</lr-dialog>`,
    )) as LyraDialog;
    expect((noHeader.shadowRoot!.querySelector('[part="header"]')) === (null)).to.equal(true);

    const noClose = (await fixture(
      html`<lr-dialog open label="Title" without-close>Body</lr-dialog>`,
    )) as LyraDialog;
    expect(noClose.withoutClose).to.equal(true);
    expect(noClose.hasAttribute('without-close')).to.equal(true);
    expect(noClose.hasAttribute('without-close-button')).to.equal(false);
    expect((noClose.shadowRoot!.querySelector('[part~="close-button"]')) === (null)).to.equal(true);
    expect(noClose.shadowRoot!.querySelector('[part="header"]')).to.exist;
  });

  it('uses with-footer as an SSR visibility hint without requiring assigned content', async () => {
    const el = (await fixture(html`<lr-dialog label="Title" with-footer>Body</lr-dialog>`)) as LyraDialog;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(footer.hidden).to.equal(false);
  });

  it('returns promises after the matching after-events for show, hide, and close', async () => {
    const el = (await fixture(html`<lr-dialog label="Title">Body</lr-dialog>`)) as LyraDialog;
    el.style.setProperty('--show-duration', '0.001ms');
    el.style.setProperty('--hide-duration', '0.001ms');
    const order: string[] = [];
    el.addEventListener('lr-after-show', () => order.push('after-show'));
    el.addEventListener('lr-after-hide', () => order.push('after-hide'));
    await el.show().then(() => order.push('show-promise'));
    await el.hide().then(() => order.push('hide-promise'));
    await el.show();
    await el.close('done').then(() => order.push('close-promise'));
    expect(order.slice(0, 4)).to.deep.equal(['after-show', 'show-promise', 'after-hide', 'hide-promise']);
    expect(order.at(-2)).to.equal('after-hide');
    expect(order.at(-1)).to.equal('close-promise');
  });

  it('applies the mapped width, backdrop, spacing, and duration properties', async () => {
    const el = (await fixture(html`
      <lr-dialog
        open
        label="Title"
        style="--width: 400px; --backdrop-filter: blur(1px); --spacing: 17px; --header-spacing: 11px; --body-spacing: 12px; --footer-spacing: 13px; --show-duration: 1ms; --hide-duration: 2ms"
      >
        Body
        <button slot="footer">Done</button>
      </lr-dialog>
    `)) as LyraDialog;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(panel.getBoundingClientRect().width).to.be.closeTo(400, 1);
    expect(getComputedStyle(backdrop).backdropFilter).to.equal('blur(1px)');
    expect(getComputedStyle(header).paddingTop).to.equal('11px');
    expect(getComputedStyle(body).paddingTop).to.equal('12px');
    expect(getComputedStyle(footer).paddingTop).to.equal('13px');
    await el.hide();

    // WebKit does not reliably invalidate a shadow descendant's padding shorthand when an
    // inherited custom property is removed at runtime. Verify the shared fallback on a fresh
    // instance so this remains a rendered-style assertion in every supported engine.
    const fallbackEl = (await fixture(html`
      <lr-dialog open label="Fallback spacing" style="--spacing: 17px">
        Body
        <button slot="footer">Done</button>
      </lr-dialog>
    `)) as LyraDialog;
    const fallbackHeader = fallbackEl.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const fallbackBody = fallbackEl.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const fallbackFooter = fallbackEl.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(getComputedStyle(fallbackHeader).paddingTop).to.equal('17px');
    expect(getComputedStyle(fallbackBody).paddingTop).to.equal('17px');
    expect(getComputedStyle(fallbackFooter).paddingTop).to.equal('17px');
    await fallbackEl.hide();

    const afterShow = oneEvent(el, 'lr-after-show');
    void el.show();
    await el.updateComplete;
    expect(animationDuration(panel, 'dialog.show')).to.equal(1);
    await afterShow;
    void el.hide();
    await el.updateComplete;
    expect(animationDuration(panel, 'dialog.hide')).to.equal(2);
  });

  it('lets lr-initial-focus veto automatic focus movement', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="dialog-focus-outside">Outside</button>
        <lr-dialog label="Title"><button id="dialog-focus-inside">Inside</button></lr-dialog>
      </div>
    `);
    const outside = wrapper.querySelector('#dialog-focus-outside') as HTMLButtonElement;
    outside.focus();
    const el = wrapper.querySelector('lr-dialog') as LyraDialog;
    let cancelable = false;
    let eventCount = 0;
    el.addEventListener('lr-initial-focus', (event) => {
      eventCount++;
      cancelable = event.cancelable;
      event.preventDefault();
    });
    void el.show();
    await el.updateComplete;
    const started = performance.now();
    while (eventCount === 0) {
      if (performance.now() - started > 2000) throw new Error('Timed out waiting for lr-initial-focus');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    expect(cancelable).to.equal(true);
    expect(eventCount).to.equal(1);
    expect((document.activeElement as HTMLElement | null)?.id).to.not.equal('dialog-focus-inside');
  });

  it('defers lr-initial-focus while CSS-hidden and emits it once when rendered', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="display: none">
        <lr-dialog label="Title" without-close><button id="hidden-dialog-target">Inside</button></lr-dialog>
      </div>
    `);
    const el = wrapper.querySelector('lr-dialog') as LyraDialog;
    let eventCount = 0;
    el.addEventListener('lr-initial-focus', () => eventCount++);

    void el.show();
    await el.updateComplete;
    expect(eventCount).to.equal(0);

    wrapper.style.display = '';
    const started = performance.now();
    while (eventCount === 0) {
      if (performance.now() - started > 2000) throw new Error('Timed out waiting for lr-initial-focus');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    expect(eventCount).to.equal(1);
    expect((document.activeElement as HTMLElement | null)?.id).to.equal('hidden-dialog-target');
  });

  it('does not repeat lr-initial-focus during a synchronous reconnect', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Title" without-close><button id="reconnected-dialog-target">Inside</button></lr-dialog>`,
    )) as LyraDialog;
    let eventCount = 0;
    el.addEventListener('lr-initial-focus', () => eventCount++);
    void el.show();
    await el.updateComplete;
    expect(eventCount).to.equal(1);

    const destination = document.createElement('div');
    document.body.append(destination);
    destination.append(el);
    await Promise.resolve();
    expect(eventCount).to.equal(1);

    await el.hide();
    destination.remove();
  });

  it('routes built-in dismiss controls through a single cancelable lr-close-request without lr-request-close', async () => {
    const el = (await fixture(html`<lr-dialog open label="Title" light-dismiss>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const requestedReasons: string[] = [];
    const hideReasons: string[] = [];
    let legacyRequests = 0;
    const vetoBackdrop = (event: Event): void => {
      const detail = (event as CustomEvent<{ reason: string }>).detail;
      requestedReasons.push(detail.reason);
      if (detail.reason === 'backdrop') event.preventDefault();
    };
    el.addEventListener('lr-request-close', () => legacyRequests++);
    el.addEventListener('lr-close-request', vetoBackdrop);
    el.addEventListener('lr-hide', (event) => {
      hideReasons.push((event as CustomEvent<{ reason: string }>).detail.reason);
    });

    (el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open).to.equal(true);

    (el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(legacyRequests).to.equal(0);
    expect(requestedReasons).to.deep.equal(['backdrop', 'close-button']);
    expect(hideReasons).to.deep.equal(['close-button']);
  });

  it('exposes modal activateExternal/deactivateExternal compatibility', async () => {
    const el = (await fixture(html`<lr-dialog open label="Title">Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    el.modal.activateExternal();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(el.open).to.equal(true);
    el.modal.deactivateExternal();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('keeps the mapped modal controller field writable', async () => {
    const el = (await fixture(html`<lr-dialog label="Title">Body</lr-dialog>`)) as LyraDialog;
    const replacement = { activateExternal: () => undefined, deactivateExternal: () => undefined };
    el.modal = replacement;
    expect(el.modal).to.equal(replacement);
  });

  it('publishes mapped aliases on the functional part nodes', async () => {
    const el = (await fixture(html`<lr-dialog open label="Title">Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const panelParts = el.shadowRoot!.querySelector('[part~="panel"]')!.getAttribute('part')!.split(/\s+/);
    const backdropParts = el.shadowRoot!.querySelector('[part~="backdrop"]')!.getAttribute('part')!.split(/\s+/);
    const closeParts = el.shadowRoot!.querySelector('[part~="close-button"]')!.getAttribute('part')!.split(/\s+/);
    expect(el.shadowRoot!.querySelector('[part~="base"]')).to.exist;
    expect(panelParts).to.include.members(['panel', 'dialog']);
    expect(backdropParts).to.include.members(['backdrop', 'overlay']);
    expect(closeParts).to.include.members(['close-button', 'close-button__base']);
  });
});

describe('focus return to a host-hidden opener', () => {
  const deepActive = (): Element | null => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  };
  const describeActive = (): string => {
    const active = deepActive();
    return active ? `${active.localName}${active.id ? `#${active.id}` : ''}` : 'null';
  };

  /** A host that hides its own opener while the dialog is open and re-shows it from its own render
   *  once it learns of the close -- a frame after `reShowOn`. */
  async function openFromHiddenOpener(reShowOn: 'lr-hide' | 'lr-after-hide'): Promise<{
    dialog: LyraDialog;
    opener: HTMLButtonElement;
    cleanup(): void;
  }> {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.id = 'dialog-opener';
    opener.textContent = 'Open';
    document.body.append(opener);
    const dialog = (await fixture(html`
      <lr-dialog label="Settings" style="--show-duration: 0ms; --hide-duration: 0ms">
        <button id="dialog-inside" type="button">Inside</button>
      </lr-dialog>
    `)) as LyraDialog;
    const onShow = (): void => {
      opener.style.visibility = 'hidden';
    };
    const onClose = (): void => {
      requestAnimationFrame(() => {
        opener.style.visibility = '';
      });
    };
    dialog.addEventListener('lr-show', onShow);
    dialog.addEventListener(reShowOn, onClose);
    opener.focus();
    await dialog.show();
    const inside = dialog.querySelector<HTMLButtonElement>('#dialog-inside')!;
    expect(deepActive() === inside, `initial focus stayed on ${describeActive()}`).to.equal(true);
    expect(opener.style.visibility).to.equal('hidden');
    return {
      dialog,
      opener,
      cleanup: () => {
        dialog.removeEventListener('lr-show', onShow);
        dialog.removeEventListener(reShowOn, onClose);
        opener.remove();
      },
    };
  }

  for (const reShowOn of ['lr-hide', 'lr-after-hide'] as const) {
    it(`returns focus to an opener the host re-shows after ${reShowOn}`, async () => {
      const { dialog, opener, cleanup } = await openFromHiddenOpener(reShowOn);
      try {
        await sendKeys({ press: 'Escape' });
        await dialog.updateComplete;
        expect(dialog.open).to.equal(false);
        await waitUntil(() => deepActive() === opener, `focus stayed on ${describeActive()}`);
      } finally {
        cleanup();
      }
    });
  }

  it('never takes back focus moved elsewhere before the deferred return runs', async () => {
    const { dialog, opener, cleanup } = await openFromHiddenOpener('lr-hide');
    const elsewhere = document.createElement('input');
    elsewhere.setAttribute('aria-label', 'Elsewhere');
    document.body.append(elsewhere);
    try {
      const closed = dialog.hide();
      await dialog.updateComplete;
      elsewhere.focus();
      await closed;
      await waitUntil(() => getComputedStyle(opener).visibility === 'visible', 'the host never re-showed its opener');
      for (let frame = 0; frame < 3; frame++) await nextFrame();
      expect(deepActive() === elsewhere, `focus moved to ${describeActive()}`).to.equal(true);
    } finally {
      elsewhere.remove();
      cleanup();
    }
  });
});

describe('lr-dialog renamed members', () => {
  const mount = async (markup: string): Promise<LyraDialog> => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.innerHTML = markup;
    const el = host.firstElementChild as LyraDialog;
    await el.updateComplete;
    return el;
  };
  const closeButtons = (el: LyraDialog): number =>
    el.shadowRoot!.querySelectorAll('[part~="close-button"]').length;
  const panelName = (el: LyraDialog): string | null =>
    el.shadowRoot!.querySelector('[part~="panel"]')!.getAttribute('aria-label');

  it('removes the close button with without-close and keeps deprecated without-close-button synced without reflection', async () => {
    const bare = await mount('<lr-dialog open label="Title">Body</lr-dialog>');
    expect(bare.withoutClose).to.be.false;
    expect(closeButtons(bare)).to.equal(1);
    expect(bare.hasAttribute('without-close')).to.be.false;
    expect(bare.hasAttribute('without-close-button')).to.be.false;
    await bare.close('api');

    const without = await mount('<lr-dialog open label="Title" without-close>Body</lr-dialog>');
    expect(without.withoutClose).to.be.true;
    expect(without.withoutCloseButton).to.be.true;
    expect(without.hasAttribute('without-close')).to.be.true;
    expect(without.hasAttribute('without-close-button')).to.be.false;
    expect(closeButtons(without)).to.equal(0);
    expect('closable' in without).to.equal(false);
    await expect(without).to.be.accessible();
    await without.close('api');

    const warnings = await captureDeprecationWarnings(
      [{ tag: 'lr-dialog', kind: 'property', name: 'withoutCloseButton' }],
      async () => {
        const aliased = await mount('<lr-dialog open label="Title" without-close-button>Body</lr-dialog>');
        expect(aliased.withoutClose).to.be.true;
        expect(aliased.withoutCloseButton).to.be.true;
        expect(aliased.hasAttribute('without-close')).to.be.true;
        expect(closeButtons(aliased)).to.equal(0);
        aliased.withoutCloseButton = false;
        await aliased.updateComplete;
        expect(aliased.withoutClose).to.be.false;
        expect(aliased.hasAttribute('without-close')).to.be.false;
        expect(closeButtons(aliased)).to.equal(1);
        await aliased.close('api');
      },
    );
    expect(warnings.map((warning) => warning.key)).to.deep.equal([
      'lyra-deprecated:lr-dialog:property:withoutCloseButton',
    ]);
  });

  it('names the panel through host aria-label while ignoring accessible-label', async () => {
    const canonical = await mount('<lr-dialog open aria-label="Announced">Body</lr-dialog>');
    expect(panelName(canonical)).to.equal('Announced');
    await expect(canonical).to.be.accessible();
    canonical.close('api');
    let aliased!: LyraDialog;
    aliased = await mount('<lr-dialog open accessible-label="Announced">Body</lr-dialog>');
    await mount('<lr-dialog accessible-label="Other">Body</lr-dialog>');
    expect(panelName(aliased)).to.equal(null);
    aliased.close('api');
  });

  it('lets the host aria-label win over the retired accessible-label', async () => {
    const el = await mount('<lr-dialog open accessible-label="Alias" aria-label="Host">Body</lr-dialog>');
    expect(panelName(el)).to.equal('Host');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(panelName(el)).to.equal(null);
    el.close('api');
  });

  it('forwards the close control under close-button-control without its removed close-button__control alias', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-dialog.canonical::part(close-button-control) { background-color: rgb(1, 2, 3); }
          lr-dialog.alias::part(close-button__control) { background-color: rgb(4, 5, 6); }
        </style>
        <lr-dialog class="canonical" open label="Canonical">Body</lr-dialog>
        <lr-dialog class="alias" label="Alias">Body</lr-dialog>
      </div>
    `);
    const [canonical, alias] = Array.from(wrapper.querySelectorAll('lr-dialog')) as LyraDialog[];
    await Promise.all([canonical!.updateComplete, alias!.updateComplete]);
    const control = (el: LyraDialog): HTMLElement =>
      el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
    expect(getComputedStyle(control(canonical!)).backgroundColor).to.equal('rgb(1, 2, 3)');
    await canonical!.close('api');
    alias!.open = true;
    await alias!.updateComplete;
    expect(getComputedStyle(control(alias!)).backgroundColor).to.not.equal('rgb(4, 5, 6)');
    await alias!.close('api');
  });
});

describe('--backdrop-color alias and with-label', () => {
  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    it(`${tag}: --backdrop-color paints the scrim and --lr-dialog-overlay-color wins`, async () => {
      const el = (await fixture(
        tag === 'lr-dialog'
          ? html`<lr-dialog label="T" open style="--backdrop-color: rgb(1, 2, 3)">b</lr-dialog>`
          : html`<lr-drawer label="T" open style="--backdrop-color: rgb(1, 2, 3)">b</lr-drawer>`,
      )) as LyraDialog;
      await el.updateComplete;
      const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
      expect(getComputedStyle(backdrop).backgroundColor).to.equal('rgb(1, 2, 3)');
      el.style.setProperty('--lr-dialog-overlay-color', 'rgb(4, 5, 6)');
      expect(getComputedStyle(backdrop).backgroundColor).to.equal('rgb(4, 5, 6)');
    });
  }

  it('with-label is a server hint only: no label content means no empty heading in the browser', async () => {
    const el = (await fixture(html`<lr-dialog with-label open>body</lr-dialog>`)) as LyraDialog;
    expect(el.withLabel).to.be.true;
    expect(el.shadowRoot!.querySelector('[part~="heading"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part~="panel"]')!.hasAttribute('aria-labelledby')).to.equal(false);
    const slotted = (await fixture(html`<lr-dialog with-label open><span slot="label">Title</span>body</lr-dialog>`)) as LyraDialog;
    expect(slotted.shadowRoot!.querySelector('[part~="heading"]')).to.exist;
    const plain = (await fixture(html`<lr-dialog open aria-label="Named">body</lr-dialog>`)) as LyraDialog;
    expect(plain.withLabel).to.be.false;
    expect(plain.shadowRoot!.querySelector('[part~="heading"]') === null).to.equal(true);
  });
});

describe('close-button__button part alias', () => {
  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    it(`${tag}: ::part(close-button__button) styles the close control`, async () => {
      const wrapper = await fixture(
        tag === 'lr-dialog'
          ? html`<div><style>lr-dialog::part(close-button__button) { background-color: rgb(7, 8, 9); }</style><lr-dialog open label="A">Body</lr-dialog></div>`
          : html`<div><style>lr-drawer::part(close-button__button) { background-color: rgb(7, 8, 9); }</style><lr-drawer open label="A">Body</lr-drawer></div>`,
      );
      const el = wrapper.querySelector(tag) as LyraDialog;
      await el.updateComplete;
      const control = el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
      expect(getComputedStyle(control).backgroundColor).to.equal('rgb(7, 8, 9)');
    });
  }
});
