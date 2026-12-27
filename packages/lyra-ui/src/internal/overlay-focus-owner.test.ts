import { aTimeout, expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { cancelDeferredFocusReturn, recordOpenerSurroundings, scheduleDeferredFocusReturn } from './deferred-focus-return.js';
import { acquireOverlayRoutingSuspension, activateOverlayStack, type OverlayStackHandle } from './overlay-stack.js';
import '../components/lr-tooltip.js';

const handles: OverlayStackHandle[] = [];
const focused = (): string => document.activeElement?.id || document.activeElement!.localName;
const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const twoFrames = async (): Promise<void> => {
  for (let i = 0; i < 2; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  await aTimeout(20);
};

/** A trigger, the control after it, and the panel it opens. */
const popup = (id: string, autofocus = true) => html`<button id="${id}-trigger">Open</button><button id="${id}-next">Next</button>
  <section id="${id}-host"><div id="${id}-panel" tabindex="-1"><button id="${id}-in" ?autofocus=${autofocus}>In</button></div></section>`;
const open = (id: string, options: { passesPress?: boolean; restoreFocusTo?: null } = {}): OverlayStackHandle => {
  const handle = activateOverlayStack({
    host: byId(`${id}-host`), panel: () => byId(`${id}-panel`), onEscape: () => undefined,
    modal: false, trapFocus: false, restoreFocusTo: byId(`${id}-trigger`), ...options,
  });
  handles.push(handle);
  return handle;
};
const close = (id: string, handle: OverlayStackHandle): void => {
  handle.deactivate();
  byId(`${id}-panel`).hidden = true;
};

describe('which overlay owns the focus', () => {
  afterEach(() => {
    for (const handle of handles.splice(0).reverse()) handle.deactivate({ restoreFocus: false });
    fixtureCleanup();
  });

  it('a popup below does not take the focus out of the popup above it', async () => {
    await fixture(html`<div>${popup('a')}${popup('b')}</div>`);
    const a = open('a'), b = open('b');
    expect(b.focusAutofocus()).to.equal(true);
    expect(a.focusAutofocus()).to.equal(false);
    expect(focused()).to.equal('b-in');
  });

  it('a popup below does not take the focus out of an interactive tooltip', async () => {
    await fixture(html`<div>${popup('a')}${popup('tip')}</div>`);
    const a = open('a'), tip = open('tip', { passesPress: true });
    tip.focusAutofocus();
    a.focusAutofocus();
    expect(focused()).to.equal('tip-in');
  });

  it('takes its focus below a tooltip that only shows text', async () => {
    await fixture(html`<div>${popup('a')}<section id="tip-host"><div id="tip-panel">Text</div></section></div>`);
    const a = open('a');
    open('tip', { passesPress: true });
    expect(a.focusAutofocus()).to.equal(true);
    expect(focused()).to.equal('a-in');
  });

  it('an interactive tooltip keeps the focus when the popup below it closes', async () => {
    await fixture(html`<div>${popup('a')}${popup('tip')}</div>`);
    const a = open('a');
    a.focusAutofocus();
    open('tip', { passesPress: true }).focusAutofocus();
    close('a', a);
    await twoFrames();
    expect(focused()).to.equal('tip-in');
  });

  it('the close of one tooltip does not disturb the next one', async () => {
    await fixture(html`<div>${popup('one')}${popup('two')}</div>`);
    byId('one-trigger').focus();
    const one = open('one', { passesPress: true });
    one.focusAutofocus();
    byId('one-trigger').remove();
    close('one', one);
    open('two', { passesPress: true }).focusAutofocus();
    await twoFrames();
    expect(focused()).to.equal('two-in');
  });

  it('focus goes near a removed opener when only a text tooltip is open below', async () => {
    await fixture(html`<div><lr-tooltip id="tip" show-delay="0" content="Text"><button>Tip</button></lr-tooltip>${popup('a')}</div>`);
    const tip = byId<HTMLElement & { show(): Promise<void>; updateComplete: Promise<unknown> }>('tip');
    await tip.updateComplete;
    await tip.show();
    byId('a-trigger').focus();
    const a = open('a');
    byId('a-in').focus();
    byId('a-trigger').remove();
    close('a', a);
    await twoFrames();
    expect(focused()).to.equal('a-next');
  });

  it('focus returns to the popup below a text tooltip when the popup above both closes', async () => {
    await fixture(html`<div>${popup('a')}${popup('b')}<section id="tip-host"><div id="tip-panel">Text</div></section></div>`);
    open('a').focusAutofocus();
    open('tip', { passesPress: true });
    const b = open('b');
    b.focusAutofocus();
    b.deactivate({ restoreFocus: false });
    expect(focused()).to.equal('a-in');
  });

  for (const how of ['disabled', 'in a frame that is removed'] as const) {
    it(`focus that the user took away stays away when its old place is ${how}`, async () => {
      await fixture(html`<div>${popup('a')}<iframe id="frame"></iframe></div>`);
      byId('a-trigger').focus();
      const a = open('a');
      a.focusAutofocus();
      if (how === 'disabled') {
        byId('a-in').blur();
        byId<HTMLButtonElement>('a-trigger').disabled = true;
      } else {
        const doc = byId<HTMLIFrameElement>('frame').contentDocument!;
        const inner = doc.createElement('button');
        doc.body.append(inner);
        inner.focus();
        byId('frame').remove();
      }
      await twoFrames();
      expect(focused()).to.equal('body');
    });
  }

  const deferred = async () => {
    await fixture(html`<div><button id="opener">Opener</button><button id="sibling">Sibling</button><button id="other">Other</button>
      <button id="fallback">Fallback</button><section id="closed"></section>${popup('b', false)}</div>`);
    return Object.assign(byId('closed'), { updateComplete: Promise.resolve(true) });
  };

  it('a return that survives the removal of its host reaches the control beside a removed opener', async () => {
    const host = await deferred();
    byId('opener').focus();
    recordOpenerSurroundings(byId('opener'));
    const opener = byId('opener');
    scheduleDeferredFocusReturn({ host, candidates: () => [opener], surviveDisconnect: true });
    opener.remove();
    host.remove();
    cancelDeferredFocusReturn(host, { preserveSurviving: true });
    await waitUntil(() => focused() === 'sibling', 'the sibling has the focus');
  });

  it('the first return of a page reaches the control beside a removed opener', async () => {
    const host = await deferred();
    const opener = byId('opener');
    opener.focus();
    recordOpenerSurroundings(opener);
    scheduleDeferredFocusReturn({ host, candidates: () => [opener] });
    opener.remove();
    await waitUntil(() => focused() === 'sibling', 'the sibling has the focus');
  });

  for (const lost of [false, true]) {
    it(`a late return moves no focus while another modal owns the page, focus lost: ${lost}`, async () => {
      const host = await deferred();
      byId('fallback').focus();
      scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')], landedIsFallback: true });
      const release = acquireOverlayRoutingSuspension(document);
      try {
        if (lost) byId('fallback').blur();
        await twoFrames();
        expect(focused()).to.equal(lost ? 'body' : 'fallback');
      } finally {
        release();
      }
    });
  }

  it('a late return of a popup inside another modal still moves the focus', async () => {
    const host = await deferred();
    const release = acquireOverlayRoutingSuspension(document);
    try {
      byId('fallback').focus();
      scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')], landedIsFallback: true });
      await waitUntil(() => focused() === 'opener', 'the opener has the focus');
    } finally {
      release();
    }
  });

  it('a popup that opened since does not stop the return of lost focus', async () => {
    const host = await deferred();
    byId('fallback').focus();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')] });
    open('b');
    byId('fallback').remove();
    await waitUntil(() => focused() === 'opener', 'the opener has the focus');
  });

  it('a popup inside the panel of an overlay above it takes its focus', async () => {
    await fixture(html`<section id="b-host"><div id="b-panel" tabindex="-1"><button id="b-in" autofocus>In</button>
      <section id="a-host"><div id="a-panel"><button id="a-in" autofocus>In</button></div></section></div></section>`);
    const a = open('a', { restoreFocusTo: null });
    open('b', { restoreFocusTo: null }).focusAutofocus();
    expect(focused()).to.equal('b-in');
    expect(a.focusAutofocus()).to.equal(true);
    expect(focused()).to.equal('a-in');
  });

  it('a late return does not take the focus from the trigger of a popup opened since', async () => {
    const host = await deferred();
    byId('fallback').focus();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')], landedIsFallback: true });
    open('b');
    await twoFrames();
    expect(focused()).to.equal('fallback');
  });

  it('a tooltip that opens on the fallback does not stop the late return', async () => {
    const host = await deferred();
    byId('fallback').focus();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')], landedIsFallback: true });
    open('b', { passesPress: true });
    await waitUntil(() => focused() === 'opener', 'the opener has the focus');
  });
});
