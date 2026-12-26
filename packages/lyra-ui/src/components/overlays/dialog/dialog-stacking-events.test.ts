import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-dialog.js';
import '../../lr-input.js';
import '../../lr-drawer.js';
import '../../lr-select.js';
import type { LyraDialog } from '../../lr-dialog.js';
import { setAnimation } from '../../../utilities/animation-registry.js';
import { DialogTestShadowInput, animationDuration } from '../../../../test/dialog-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dialog', 'accessible-label');

customElements.define('dialog-test-shadow-input', DialogTestShadowInput);

describe('aria-label host attribute (ARIA-name forwarding)', () => {
  it('wins over the label prop -- previously silently ignored', async () => {
    const el = (await fixture(
      html`<lr-dialog open label="Delete item?" aria-label="Custom name">body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.getAttribute('aria-label')).to.equal('Custom name');
    expect(panel.hasAttribute('aria-labelledby')).to.be.false;
    // The label prop's own sr-only element must not render once aria-label wins.
    expect((el.shadowRoot!.querySelector('[part="label"]')) == null).to.be.true;
    el.open = false;
  });

  it('wins over the heading prop for naming without suppressing its visible header chrome', async () => {
    const el = (await fixture(
      html`<lr-dialog open heading="Title" aria-label="Custom name">body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.getAttribute('aria-label')).to.equal('Custom name');
    expect(panel.hasAttribute('aria-labelledby')).to.be.false;
    expect(el.shadowRoot!.querySelector('[part~="heading"]')?.textContent).to.equal('Title');
    el.open = false;
  });

  it('wins even over a slotted heading', async () => {
    const el = (await fixture(
      html`<lr-dialog open aria-label="Custom name"><h2>Real heading</h2></lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.getAttribute('aria-label')).to.equal('Custom name');
    expect(panel.hasAttribute('aria-labelledby')).to.be.false;
    el.open = false;
  });

  it('preserves an explicitly empty host aria-label instead of restoring another name source', async () => {
    const el = (await fixture(
      html`<lr-dialog open label="Visible title" aria-label="">body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;

    expect(panel.hasAttribute('aria-label')).to.equal(true);
    expect(panel.getAttribute('aria-label')).to.equal('');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part~="heading"]')?.textContent).to.equal('Visible title');
    el.open = false;
  });

  it("leaves today's 3-tier precedence untouched when aria-label is left unset (regression)", async () => {
    const el = (await fixture(html`<lr-dialog open label="Delete item?">body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    expect(panel.hasAttribute('aria-label')).to.be.false;
    expect(panel.getAttribute('aria-labelledby')).to.exist;
    el.open = false;
  });

  it('is accessible with only a host aria-label attribute set (no label/heading props)', async () => {
    const el = (await fixture(
      html`<lr-dialog aria-label="Delete item?" open>Are you sure?</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('panel width size ladder', () => {
  const maxInlineSizeFor = async (size?: string): Promise<string> => {
    const el = (await fixture(
      size == null
        ? html`<lr-dialog label="Untitled" open>body</lr-dialog>`
        : html`<lr-dialog label="Untitled" open size=${size}>body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    return getComputedStyle(panel).maxInlineSize;
  };

  it('defaults size to m and reflects every assignment onto the host attribute', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled"></lr-dialog>`)) as LyraDialog;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    el.size = 'xl';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('xl');
  });

  it('steps the panel max-inline-size across the shared six-step ladder, in both spellings, with the unset default on m', async () => {
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const expectFor = async (size: string | undefined, rem: number): Promise<void> => {
      expect(await maxInlineSizeFor(size), `size=${String(size)}`).to.equal(`min(${rem * remPx}px, 100%)`);
    };
    await expectFor(undefined, 32);
    await expectFor('2xs', 20);
    await expectFor('xs', 24);
    await expectFor('s', 28);
    await expectFor('small', 28);
    await expectFor('m', 32);
    await expectFor('medium', 32);
    await expectFor('l', 38);
    await expectFor('large', 38);
    await expectFor('xl', 48);
  });
});

describe('stacked dialogs', () => {
  it('closes only the topmost dialog on Escape, leaving dialogs beneath it open', async () => {
    const bottom = (await fixture(html`<lr-dialog label="Bottom" open>bottom body</lr-dialog>`)) as LyraDialog;
    const top = (await fixture(html`<lr-dialog label="Top" open>top body</lr-dialog>`)) as LyraDialog;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await bottom.updateComplete;
    await top.updateComplete;

    expect(top.open, 'the topmost dialog should close').to.be.false;
    expect(bottom.open, 'the dialog beneath it should remain open').to.be.true;

    bottom.close('api');
    await bottom.updateComplete;
  });

  it('closes the new topmost dialog on a second Escape once the original topmost is gone', async () => {
    const bottom = (await fixture(html`<lr-dialog label="Bottom" open>bottom body</lr-dialog>`)) as LyraDialog;
    const top = (await fixture(html`<lr-dialog label="Top" open>top body</lr-dialog>`)) as LyraDialog;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await bottom.updateComplete;
    await top.updateComplete;
    expect(top.open).to.be.false;
    expect(bottom.open).to.be.true;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await bottom.updateComplete;
    expect(bottom.open, 'now-topmost dialog should close on the next Escape').to.be.false;
  });

  it('does not swallow Tab for the topmost dialog when a dialog beneath it has no focusable content', async () => {
    const bottom = (await fixture(html`<lr-dialog label="Bottom" open><p>no controls</p></lr-dialog>`)) as LyraDialog;
    const top = (await fixture(
      html`<lr-dialog label="Top" open
        ><button>first</button><button>middle</button><button>last</button></lr-dialog
      >`,
    )) as LyraDialog;
    await top.updateComplete;

    // Focus a middle button -- neither wrap branch in top's own handler
    // should fire, so the only way defaultPrevented ends up true is if the
    // non-topmost (bottom) dialog's zero-focusable early-return wrongly swallows it.
    const middle = top.querySelectorAll<HTMLButtonElement>('button')[1];
    if (!middle) throw new Error('expected the top dialog to render a middle button');
    middle.focus();

    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);

    expect(tab.defaultPrevented, 'a non-topmost dialog with no focusable content must not swallow Tab').to.be.false;

    top.close('api');
    bottom.close('api');
    await top.updateComplete;
    await bottom.updateComplete;
  });
});

describe('lightDismiss', () => {
  it('a backdrop click dismisses when set', async () => {
    const el = (await fixture(html`<lr-dialog light-dismiss open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    backdrop.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  // Opt-in, matching `wa-dialog`. The attribute used to be `no-light-dismiss`, whose default left
  // backdrop dismissal ON -- a mechanical `wa-` -> `lr-` rename therefore flipped the behaviour
  // silently, which is worse than not renaming at all.
  it('a backdrop click does nothing by default', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    expect(el.lightDismiss).to.be.false;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    backdrop.click();
    await el.updateComplete;
    expect(el.open).to.be.true;
  });
});

describe('close() respects preventDefault()', () => {
  it('a lr-close-request listener calling preventDefault() stops the dialog from closing, for every close path', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    el.addEventListener('lr-close-request', (e) => e.preventDefault());

    // Escape.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(el.open).to.be.true;

    // Close button.
    (el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open).to.be.true;

    // Backdrop.
    (el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open).to.be.true;

    // A consumer's own close() call.
    el.close('api');
    await el.updateComplete;
    expect(el.open).to.be.true;
  });

  it('close() still closes normally when nothing calls preventDefault() (regression)', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    el.close('api');
    expect(el.open).to.be.false;
  });

  it('lr-close-request is cancelable', async () => {
    const el = (await fixture(html`<lr-dialog open>Body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-close-request');
    el.close('api');
    const event = await listener;
    expect((event as Event).cancelable).to.be.true;
  });
});

describe('external removal while open', () => {
  it('emits lr-close with reason "unmount" when removed from the DOM without calling close()', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    let detail: unknown;
    let count = 0;
    el.addEventListener('lr-close', (e) => {
      count++;
      detail = (e as CustomEvent).detail;
    });

    el.remove();
    // The emit is deferred a microtask so a synchronous reparent (disconnect
    // immediately followed by reconnect) isn't mistaken for a real removal.
    await Promise.resolve();
    await Promise.resolve();

    expect(count).to.equal(1);
    expect(detail).to.deep.equal({ reason: 'unmount' });
    expect(el.open).to.be.false;
  });

  it('does not emit lr-close on a synchronous reparent while still open', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    let count = 0;
    el.addEventListener('lr-close', () => count++);

    const otherContainer = document.createElement('div');
    document.body.appendChild(otherContainer);
    otherContainer.appendChild(el); // disconnect + reconnect synchronously, same instance

    await Promise.resolve();
    await Promise.resolve();

    expect(count, 'a reparent must not be mistaken for a real removal').to.equal(0);
    expect(el.open).to.be.true;

    el.close('api');
    await el.updateComplete;
    otherContainer.remove();
  });
});

describe('unified show/hide lifecycle', () => {
  it('emits lr-show before the dialog opens, then lr-after-show once the enter animation finishes', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const order: string[] = [];
    let openWhenShowFired: boolean | undefined;
    el.addEventListener('lr-show', () => {
      order.push('lr-show');
      openWhenShowFired = el.open;
    });
    el.addEventListener('lr-after-show', () => order.push('lr-after-show'));

    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    expect(el.open, 'show() opens synchronously once lr-show is not vetoed').to.be.true;
    await afterShow;

    expect(order).to.deep.equal(['lr-show', 'lr-after-show']);
    expect(openWhenShowFired, 'lr-show announces an impending open, not a completed one').to.be.false;
    el.close('api');
  });

  it('emits cancelable lr-close-request before committing, then non-cancelable lr-hide, lr-close, and lr-after-hide', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const order: string[] = [];
    let openWhenCloseRequestFired: boolean | undefined;
    let openWhenHideFired: boolean | undefined;
    let hideCancelable: boolean | undefined;
    let hideDetail: unknown;
    el.addEventListener('lr-close-request', () => {
      order.push('lr-close-request');
      openWhenCloseRequestFired = el.open;
    });
    el.addEventListener('lr-hide', (event) => {
      order.push('lr-hide');
      openWhenHideFired = el.open;
      hideCancelable = event.cancelable;
      hideDetail = (event as CustomEvent).detail;
    });
    el.addEventListener('lr-close', () => order.push('lr-close'));
    el.addEventListener('lr-after-hide', () => order.push('lr-after-hide'));

    const afterHide = oneEvent(el, 'lr-after-hide');
    el.hide();
    expect(el.open).to.be.false;
    await afterHide;

    expect(order).to.deep.equal(['lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide']);
    expect(openWhenCloseRequestFired, 'lr-close-request precedes the state commit').to.be.true;
    expect(openWhenHideFired, 'lr-hide follows acceptance once open commits false').to.be.false;
    expect(hideCancelable, 'lr-hide is a non-cancelable post-acceptance notification').to.be.false;
    expect(hideDetail).to.deep.equal({ reason: 'api' });
  });

  it('lr-show is cancelable and a veto leaves both the property and the attribute closed', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    let cancelable: boolean | undefined;
    el.addEventListener('lr-show', (event) => {
      cancelable = (event as Event).cancelable;
      (event as Event).preventDefault();
    });

    el.show();
    await el.updateComplete;

    expect(cancelable).to.be.true;
    expect(el.open).to.be.false;
    expect(el.hasAttribute('open')).to.be.false;
    expect(pageOverflow()).to.equal('');
  });

  it('lr-close-request is the single cancelable veto and keeps the dialog open for every close path', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    let hideCount = 0;
    let closeCount = 0;
    el.addEventListener('lr-hide', () => hideCount++);
    el.addEventListener('lr-close', () => closeCount++);
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-close-request', veto);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(el.open, 'Escape').to.be.true;

    (el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.open, 'close button').to.be.true;

    el.hide();
    await el.updateComplete;
    expect(el.open, 'hide()').to.be.true;

    el.open = false;
    await el.updateComplete;
    expect(el.open, 'open = false').to.be.true;
    expect(el.hasAttribute('open'), 'the reflected attribute must not drift from the vetoed state').to.be.true;
    expect(hideCount, 'a vetoed lr-close-request never reaches lr-hide').to.equal(0);
    expect(closeCount, 'a vetoed lr-close-request never reaches lr-close').to.equal(0);

    // Positive control: with the veto listener removed, the same request closes the dialog.
    el.removeEventListener('lr-close-request', veto);
    await el.hide();
    expect(el.open, 'hide() once the veto listener is removed').to.be.false;
    expect(hideCount, 'the unvetoed close reaches lr-hide').to.equal(1);
    expect(closeCount, 'the unvetoed close reaches lr-close').to.equal(1);
  });

  it('assigning open drives the same lifecycle as show()/hide()', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const shown = oneEvent(el, 'lr-show');
    el.open = true;
    await shown;
    expect(el.open).to.be.true;

    const hidden = oneEvent(el, 'lr-hide');
    el.open = false;
    await hidden;
    expect(el.open).to.be.false;
  });

  it('fires no lifecycle events for markup that renders open from the start', async () => {
    let fired = 0;
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
      el.addEventListener(name, () => fired++);
    }
    await el.updateComplete;
    expect(fired).to.equal(0);
    expect(el.open).to.be.true;
    el.close('api');
  });

  it('lr-after-show and lr-after-hide are not cancelable', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const shown = oneEvent(el, 'lr-after-show');
    el.show();
    expect((await shown).cancelable).to.be.false;
    const hidden = oneEvent(el, 'lr-after-hide');
    el.hide();
    expect((await hidden).cancelable).to.be.false;
  });

  it('show()/hide() are no-ops in the state they already represent', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    let count = 0;
    for (const name of ['lr-show', 'lr-hide']) el.addEventListener(name, () => count++);
    el.hide();
    expect(count).to.equal(0);
    el.show();
    expect(count).to.equal(1);
    el.show();
    expect(count).to.equal(1);
  });
});

describe('top layer', () => {
  it('promotes an open dialog into the browser top layer, so a consumer stacking context cannot trap it', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    expect(CSS.supports('selector(:popover-open)'), 'this browser must support the popover top layer').to.be.true;
    expect(el.matches(':popover-open')).to.be.false;

    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await el.updateComplete;
    expect(el.getAttribute('popover'), 'manual, so the UA never light-dismisses it out from under us').to.equal(
      'manual',
    );
    expect(el.matches(':popover-open'), 'an open dialog is in the top layer').to.be.true;
    await afterShow;

    const afterHide = oneEvent(el, 'lr-after-hide');
    el.close('api');
    await afterHide;
    expect(el.matches(':popover-open'), 'a closed dialog leaves the top layer').to.be.false;
  });

  it('renders above a consumer stacking context that would otherwise trap a z-index overlay', async () => {
    const frame = (await fixture(html`
      <div>
        <div id="trap" style="position: relative; z-index: 2147483647; isolation: isolate;">
          <div id="blocker" style="position: absolute; inset: 0; background: red;"></div>
        </div>
        <lr-dialog label="Untitled" light-dismiss><button>inside</button></lr-dialog>
      </div>
    `)) as HTMLElement;
    const el = frame.querySelector('lr-dialog') as LyraDialog;
    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await afterShow;

    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const box = panel.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    // elementFromPoint reports the deepest light-DOM element, which for slotted dialog content is
    // the slotted node itself -- so the assertion is "the hit landed inside the dialog", not
    // "the hit is the host". Comparing an id/containment keeps a DOM node out of chai's actual.
    expect(hit?.id, 'the trapping stacking context must not be on top').to.not.equal('blocker');
    expect(hit !== null && (hit === el || el.contains(hit)), 'the hit landed inside the dialog').to.be.true;
    el.close('api');
  });

  it('re-promotes an open dialog after a reparent', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const otherContainer = document.createElement('div');
    document.body.appendChild(otherContainer);
    otherContainer.appendChild(el);
    await el.updateComplete;

    expect(el.matches(':popover-open')).to.be.true;
    el.close('api');
    await el.updateComplete;
    otherContainer.remove();
  });
});

describe('initial focus', () => {
  it('honours [autofocus] on slotted content instead of the first focusable element', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Untitled"><button>first</button><button autofocus>second</button></lr-dialog>`,
    )) as LyraDialog;
    el.show();
    await el.updateComplete;

    expect((document.activeElement as HTMLElement | null)?.textContent).to.equal('second');
    el.close('api');
  });

  it('reaches an [autofocus] target inside a slotted element own shadow root', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Untitled"
        ><button>first</button><dialog-test-shadow-input autofocus></dialog-test-shadow-input></lr-dialog
      >`,
    )) as LyraDialog;
    el.show();
    await el.updateComplete;

    const host = el.querySelector('dialog-test-shadow-input') as HTMLElement;
    expect(host.shadowRoot!.activeElement?.tagName).to.equal('INPUT');
    el.close('api');
  });

  it('focuses an autofocus select appended in the same task as show()', async () => {
    const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Edit"></lr-dialog>`);
    const select = document.createElement('lr-select');
    select.setAttribute('autofocus', '');
    select.setAttribute('label', 'Category');
    dialog.append(select);
    void dialog.show();
    await waitUntil(() => Boolean(select.shadowRoot?.activeElement) && document.activeElement === select);
    await dialog.close('api');
  });

  it('retries a marked custom control after its first render without stealing a later focus move', async () => {
    for (const move of [false, true]) {
      const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Edit">
        <button>Fallback</button><button>Other</button><dialog-pending-field autofocus style="display:inline-block;min-inline-size:2rem;min-block-size:1rem"></dialog-pending-field>
      </lr-dialog>`);
      const field = dialog.querySelector('dialog-pending-field')!;
      const shadow = field.attachShadow({ mode: 'open' });
      void dialog.show();
      await dialog.updateComplete;
      expect(document.activeElement === dialog.querySelector('button')).to.equal(true);
      const input = document.createElement('input');
      shadow.append(input);
      if (move) await focusByKeyboard(dialog.querySelectorAll('button')[1]!);
      await nextFrame();
      expect(shadow.activeElement === input).to.equal(!move);
      await dialog.close('api');
    }
  });

  it('falls back to the first focusable element when nothing is marked (regression)', async () => {
    const el = (await fixture(
      html`<lr-dialog label="Untitled"><button>first</button><button>second</button></lr-dialog>`,
    )) as LyraDialog;
    el.show();
    await el.updateComplete;

    expect((document.activeElement as HTMLElement | null)?.textContent).to.equal('first');
    el.close('api');
  });
});

describe('enter/exit animation', () => {
  it('animates the panel and the backdrop from the motion tokens on open and on close', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;

    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    expect(panel.getAnimations().length, 'the panel runs an enter animation').to.be.greaterThan(0);
    expect(backdrop.getAnimations().length, 'the backdrop runs an enter animation').to.be.greaterThan(0);
    await afterShow;

    el.close('api');
    await el.updateComplete;
    expect(panel.getAnimations().length, 'the panel runs an exit animation').to.be.greaterThan(0);
    expect(
      getComputedStyle(el).display,
      'the host stays rendered until the exit animation completes',
    ).to.not.equal('none');
    await oneEvent(el, 'lr-after-hide');
    expect(getComputedStyle(el).display, 'the host is hidden once the exit animation completes').to.equal('none');
  });

  it('exposes per-surface duration knobs', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;

    el.style.setProperty('--lr-dialog-panel-duration', '400ms');
    el.style.setProperty('--lr-dialog-backdrop-duration', '250ms');
    const shown = el.show();
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;
    expect(animationDuration(panel, 'dialog.show')).to.equal(400);
    expect(animationDuration(backdrop, 'dialog.overlay.show')).to.equal(250);
    await shown;
    await el.close('api');
  });

  // prefers-reduced-motion cannot be emulated from inside the test runner, so the reduced-motion
  // branch is exercised by writing exactly what the reduced-motion block in tokens.styles.ts
  // writes -- the duration tokens the animation resolves through.
  it('flattens to the reduced-motion duration and still completes both lifecycles', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    el.style.setProperty('--lr-duration-base', '0.001ms');
    el.style.setProperty('--lr-duration-fast', '0.001ms');
    const afterShow = oneEvent(el, 'lr-after-show');
    el.show();
    await afterShow;

    const afterHide = oneEvent(el, 'lr-after-hide');
    el.close('api');
    await afterHide;
    expect(el.open).to.be.false;
  });

  it('resolves per-dialog panel/backdrop overrides and keeps the after-event before promise settlement', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled">body</lr-dialog>`)) as LyraDialog;
    const releasePanel = setAnimation(el, 'dialog.show', {
      keyframes: [{ opacity: 0.15 }, { opacity: 0.85 }],
      options: { duration: 10_000 },
    });
    const releaseBackdrop = setAnimation(el, 'dialog.overlay.show', null);
    const releasePanelHide = setAnimation(el, 'dialog.hide', null);
    const releaseBackdropHide = setAnimation(el, 'dialog.overlay.hide', null);
    const order: string[] = [];
    el.addEventListener('lr-after-show', () => order.push('after-show'));
    el.addEventListener('lr-after-hide', () => order.push('after-hide'));
    try {
      const shown = el.show().then(() => order.push('show-promise'));
      await el.updateComplete;
      const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
      const animation = panel.getAnimations().find((candidate) => candidate.id === 'dialog.show');
      expect(animation?.id).to.equal('dialog.show');
      const effect = animation?.effect;
      if (!(effect instanceof KeyframeEffect)) {
        throw new Error('expected dialog.show to use a KeyframeEffect');
      }
      expect(String(effect.getKeyframes()[0]?.['opacity'])).to.equal('0.15');
      animation?.finish();
      await shown;

      await el.hide().then(() => order.push('hide-promise'));
      expect(order).to.deep.equal(['after-show', 'show-promise', 'after-hide', 'hide-promise']);
    } finally {
      releaseBackdropHide();
      releasePanelHide();
      releaseBackdrop();
      releasePanel();
    }
  });
});

describe('header chrome', () => {
  it('renders the label slot in the header and names the panel from it', async () => {
    const el = (await fixture(
      html`<lr-dialog open><span slot="label">Rich <em>title</em></span>body</lr-dialog>`,
    )) as LyraDialog;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const heading = el.shadowRoot!.querySelector('[part~="heading"]') as HTMLElement;

    expect(el.shadowRoot!.querySelectorAll('[part="header"]').length).to.equal(1);
    expect(heading.querySelector('slot[name="label"]')).to.exist;
    expect(panel.getAttribute('aria-labelledby')).to.equal(heading.id);
    el.close('api');
  });

  it('renders the header-actions slot before the close button', async () => {
    const el = (await fixture(
      html`<lr-dialog heading="Title" open
        ><button slot="header-actions">Help</button>body</lr-dialog
      >`,
    )) as LyraDialog;
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const actions = el.shadowRoot!.querySelector('[part="header-actions"]') as HTMLElement;
    const closeButton = el.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement;

    expect((actions) != null).to.equal(true);
    expect(
      actions.compareDocumentPosition(closeButton) & Node.DOCUMENT_POSITION_FOLLOWING,
      'header-actions come before the close button',
    ).to.be.greaterThan(0);
    expect(header.contains(actions)).to.be.true;
    el.close('api');
  });

  it('withoutHeader suppresses the header row even when heading/close button/label-slot are set', async () => {
    const el = (await fixture(
      html`<lr-dialog heading="Title" without-header open
        ><span slot="label">Rich</span>body</lr-dialog
      >`,
    )) as LyraDialog;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="header"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part~="close-button"]').length).to.equal(0);
    el.close('api');
  });

  it('uses the mapped title and close chrome when opt-outs are unset', async () => {
    const el = (await fixture(html`<lr-dialog label="Untitled" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    expect(el.withoutHeader).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="header"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part~="close-button"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="header-actions"]').length).to.equal(0);
    el.close('api');
  });

  it('lets a consumer retheme region padding and the backdrop filter', async () => {
    const el = (await fixture(html`<lr-dialog heading="Title" open>body</lr-dialog>`)) as LyraDialog;
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector('[part~="backdrop"]') as HTMLElement;

    el.style.setProperty('--lr-dialog-spacing', '31px');
    el.style.setProperty('--lr-dialog-backdrop-filter', 'blur(3px)');
    await el.updateComplete;
    expect(getComputedStyle(body).paddingTop).to.equal('31px');
    expect(getComputedStyle(backdrop).backdropFilter).to.equal('blur(3px)');
    el.close('api');
  });

  it('is accessible with the label and header-actions slots populated', async () => {
    const el = (await fixture(
      html`<lr-dialog open
        ><span slot="label">Delete item?</span><button slot="header-actions">Help</button>Are you
        sure?</lr-dialog
      >`,
    )) as LyraDialog;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="header-actions"]').length).to.equal(1);
    await expect(el).to.be.accessible();
    el.close('api');
  });
});
