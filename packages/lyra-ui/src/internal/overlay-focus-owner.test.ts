import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../test/frames.js';
import { cancelDeferredFocusReturn, recordOpenerSurroundings, scheduleDeferredFocusReturn } from './deferred-focus-return.js';
import { acquireOverlayRoutingSuspension, activateOverlayStack, type OverlayStackHandle } from './overlay-stack.js';
import '../components/lr-tooltip.js';

const handles: OverlayStackHandle[] = [];
const focused = (): string => document.activeElement?.id || document.activeElement!.localName;
const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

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

  it('a popup below does not take the focus from the trigger of a popup above that leaves it there', async () => {
    await fixture(html`<div>${popup('a')}${popup('b', false)}</div>`);
    const a = open('a');
    byId('b-trigger').focus();
    open('b');
    expect(a.focusAutofocus()).to.equal(false);
    expect(focused()).to.equal('b-trigger');
  });

  it('a late autofocus control does not take the focus once an external modal is open', async () => {
    const tag = 'test-late-autofocus';
    if (!customElements.get(tag)) {
      customElements.define(tag, class extends HTMLElement {
        private done!: () => void;
        readonly updateComplete = new Promise<void>((resolve) => { this.done = resolve; });
        reveal(): void {
          this.attachShadow({ mode: 'open' }).innerHTML = '<input>';
          this.done();
        }
      });
    }
    await fixture(html`<div><button id="outside">Outside</button><section id="a-host"><div id="a-panel" tabindex="-1">
      <test-late-autofocus id="late" autofocus></test-late-autofocus></div></section></div>`);
    byId('outside').focus();
    open('a', { restoreFocusTo: null }).focusAutofocus();
    const release = acquireOverlayRoutingSuspension(document);
    try {
      byId<HTMLElement & { reveal(): void }>('late').reveal();
      await twoFrames();
      expect(focused()).to.equal('outside');
    } finally {
      release();
    }
  });

  it('returns the focus when a popup closes below a tooltip that only shows text', async () => {
    await fixture(html`<div>${popup('a')}<section id="tip-host"><div id="tip-panel">Text</div></section></div>`);
    const a = open('a');
    byId('a-in').focus();
    open('tip', { passesPress: true });
    close('a', a);
    expect(focused()).to.equal('a-trigger');
  });

  it('a modal below a tooltip that only shows text takes lost focus back', async () => {
    await fixture(html`<div>${popup('d')}<section id="tip-host"><div id="tip-panel">Text</div></section>${popup('hint')}</div>`);
    const modal = activateOverlayStack({
      host: byId('d-host'), panel: () => byId('d-panel'), onEscape: () => undefined, modal: true, trapFocus: true,
    });
    handles.push(modal);
    modal.focusInitial();
    open('tip', { passesPress: true });
    const hint = open('hint');
    byId('d-in').blur();
    hint.deactivate({ restoreFocus: false });
    await waitUntil(() => focused() === 'd-in');
  });

  for (const tooltip of [false, true]) {
    it(`finds the focus inside a closed shadow root, with ${tooltip ? 'an interactive tooltip' : 'a popup'} above`, async () => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      const root = host.attachShadow({ mode: 'closed' });
      const part = (id: string): string => `<section id="${id}-host"><div id="${id}-panel" tabindex="-1">
        <button id="${id}-in" autofocus>In</button></div></section>`;
      root.innerHTML = `<button id="trigger">Open</button>${part('a')}${part('b')}`;
      const get = (id: string): HTMLElement => root.getElementById(id)!;
      const activate = (id: string, passesPress = false): OverlayStackHandle => {
        const handle = activateOverlayStack({
          host: get(`${id}-host`), panel: () => get(`${id}-panel`), onEscape: () => undefined,
          modal: false, trapFocus: false, passesPress,
        });
        handles.push(handle);
        return handle;
      };
      get('trigger').focus();
      const a = activate('a'), b = activate('b', tooltip);
      expect([b.focusAutofocus(), a.focusAutofocus(), root.activeElement?.id]).to.deep.equal([true, false, 'b-in']);
      b.deactivate({ restoreFocus: false });
      expect(root.activeElement?.id).to.equal('a-in');
      a.deactivate();
      expect(root.activeElement?.id).to.equal('trigger');
    });
  }

  it('finds the focus on content of a component inside a closed shadow root', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = '<button id="trigger">Open</button><div id="component"><button id="content">In</button></div>';
    const component = root.getElementById('component')!;
    component.attachShadow({ mode: 'open' }).innerHTML = '<div id="panel" tabindex="-1"><slot></slot></div>';
    root.getElementById('trigger')!.focus();
    const handle = activateOverlayStack({
      host: component, panel: () => component.shadowRoot!.querySelector<HTMLElement>('#panel'),
      onEscape: () => undefined, modal: false, trapFocus: false,
    });
    handles.push(handle);
    root.getElementById('content')!.focus();
    handle.deactivate();
    expect(root.activeElement?.id).to.equal('trigger');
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

  it('an interactive tooltip opened from the fallback target stops a late return', async () => {
    const host = await deferred();
    byId('fallback').focus();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')], landedIsFallback: true });
    open('b', { passesPress: true });
    await twoFrames();
    expect(focused()).to.equal('fallback');
  });

  it('a modal that opened since stops the return of lost focus', async () => {
    const host = await deferred();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')] });
    handles.push(activateOverlayStack({
      host: byId('b-host'), panel: () => byId('b-panel'), onEscape: () => undefined, modal: true, trapFocus: true,
    }));
    await twoFrames();
    expect(focused()).to.equal('body');
  });

  it('a control that had the focus since and was removed stops the return', async () => {
    const host = await deferred();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')] });
    byId('other').focus();
    byId('other').remove();
    await twoFrames();
    expect(focused()).to.equal('body');
  });

  for (const mode of ['open', 'closed'] as const) {
    it(`a control in the same ${mode} shadow root that had the focus since stops the return`, async () => {
      const app = await fixture<HTMLDivElement>(html`<div></div>`);
      const root = app.attachShadow({ mode });
      root.innerHTML = '<button id="opener">A</button><button id="fallback">B</button><button id="other">C</button><section id="closed"></section>';
      const get = (id: string): HTMLElement => root.getElementById(id)!;
      get('fallback').focus();
      const host = Object.assign(get('closed'), { updateComplete: Promise.resolve(true) });
      scheduleDeferredFocusReturn({ host, candidates: () => [get('opener')], landedIsFallback: true });
      get('other').focus();
      get('other').remove();
      await twoFrames();
      expect(root.activeElement === null).to.equal(true);
    });
  }

  it('a host that is already removed, inside a link, leaves the focus where the user moved it', async () => {
    const page = await fixture<HTMLElement>(html`<div><button id="opener">A</button><button id="fallback">B</button><button id="other">C</button></div>`);
    const link = Object.assign(document.createElement('a'), { href: 'https://example.com/' });
    const host = Object.assign(document.createElement('section'), { updateComplete: Promise.resolve(true) });
    link.append(host);
    page.querySelector<HTMLElement>('#fallback')!.focus();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')], landedIsFallback: true, surviveDisconnect: true });
    byId('other').focus();
    byId('other').remove();
    await twoFrames();
    expect(focused()).to.equal('body');
  });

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

  it('a tooltip that only shows text does not stop the late return', async () => {
    const host = await deferred();
    byId('b-in').remove();
    byId('fallback').focus();
    scheduleDeferredFocusReturn({ host, candidates: () => [byId('opener')], landedIsFallback: true });
    open('b', { passesPress: true });
    await waitUntil(() => focused() === 'opener', 'the opener has the focus');
  });
});
