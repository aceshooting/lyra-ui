import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-widget.js';
import type { LyraWidget, LyraWidgetView } from '../../lr-widget.js';

type Described = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };
const reflects = Reflect.has(Element.prototype, 'ariaDescribedByElements');
const describedIds = (element: Described | null | undefined): string[] =>
  element ? Array.from(element.ariaDescribedByElements ?? []).map((target) => target.id) : [];

const part = (el: LyraWidget, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

describe('lr-widget hardening', () => {
  it('paints the pressed view toggle Highlight under forced colors, resting and held', async function () {
    const el = await fixture<LyraWidget>(html`<lr-widget></lr-widget>`);
    el.views = [{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }];
    el.activeViewId = 'a';
    await el.updateComplete;
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const probe = document.createElement('span');
      probe.style.backgroundColor = 'Highlight';
      probe.style.color = 'HighlightText';
      document.body.append(probe);
      const highlight = [getComputedStyle(probe).backgroundColor, getComputedStyle(probe).color];
      probe.remove();
      const pressed = el.shadowRoot!.querySelector<HTMLElement>('[part="view-toggle"][aria-pressed="true"]')!;
      const paint = (): string[] => [getComputedStyle(pressed).backgroundColor, getComputedStyle(pressed).color];
      // The toggle's colour transition runs into the forced palette; compare the settled paint.
      await waitUntil(() => paint().join() === highlight.join(), 'pressed toggle settles on Highlight', { timeout: 2000 }).catch(() => undefined);
      expect(paint()).to.deep.equal(highlight);
      await hoverUntilMatched(pressed, 'the pressed toggle never matched :hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => pressed.matches(':active'), 'the pressed toggle never matched :active');
      // Outlast the colour transition, so a held fill that differs has arrived.
      for (const animation of pressed.getAnimations()) await animation.finished.catch(() => undefined);
      expect(pressed.matches(':active'), 'still held').to.equal(true);
      expect(paint(), 'held').to.deep.equal(highlight);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('leaves focus in a stacked topmost overlay when a fullscreen widget below it collapses or expands', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-widget id="below" collapsible expandable label="Below"><button>Below action</button></lr-widget>
      <lr-widget id="above" expandable label="Above"><button id="above-action">Above action</button></lr-widget>
    </div>`);
    const below = wrapper.querySelector<LyraWidget>('#below')!;
    const above = wrapper.querySelector<LyraWidget>('#above')!;
    try {
      below.fullscreen = true;
      await below.updateComplete;
      above.fullscreen = true;
      await above.updateComplete;
      const action = wrapper.querySelector<HTMLElement>('#above-action')!;
      await focusByKeyboard(action, above);
      expect(deepActiveElementIn(document) === action).to.equal(true);
      below.collapsed = true;
      await below.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(deepActiveElementIn(document) === action, 'collapse keeps the stacked focus').to.equal(true);
      below.collapsed = false;
      await below.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(deepActiveElementIn(document) === action, 'expand keeps the stacked focus').to.equal(true);
    } finally {
      above.fullscreen = false;
      below.fullscreen = false;
      await above.updateComplete;
      await below.updateComplete;
    }
  });

  it('still reclaims focus a fullscreen collapse hid', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget collapsible expandable label="Panel"
      ><button id="inner">Inner</button></lr-widget
    >`);
    try {
      el.fullscreen = true;
      await el.updateComplete;
      await focusByKeyboard(el.querySelector<HTMLElement>('#inner')!, el);
      el.collapsed = true;
      await el.updateComplete;
      await waitUntil(() => {
        const active = deepActiveElementIn(document);
        return active !== null && active !== document.body && el.shadowRoot!.contains(active);
      }, 'focus stays inside the fullscreen panel');
    } finally {
      el.fullscreen = false;
      await el.updateComplete;
    }
  });

  it('describes the fullscreen dialog with a target added after it opened', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div
      ><lr-widget expandable label="W" aria-describedby="late-note" fullscreen>Body</lr-widget></div
    >`);
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    try {
      await el.updateComplete;
      if (!reflects) return;
      const note = document.createElement('p');
      note.id = 'late-note';
      note.textContent = 'Late description';
      wrapper.append(note);
      const dialog = (): Described | null =>
        el.shadowRoot!.querySelector<Described>('[part="base"][role="dialog"], [data-native-modal-carrier]');
      await waitUntil(() => describedIds(dialog()).join() === 'late-note', 'late target described');
    } finally {
      el.fullscreen = false;
      await el.updateComplete;
    }
  });

  it('describes only the native carrier, never the role-less base, while a native modal carries the widget', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <p id="carrier-note">Explains the panel</p>
      <dialog><button>Older action</button></dialog>
      <lr-widget expandable label="Panel" aria-describedby="carrier-note">Body</lr-widget>
    </div>`);
    const older = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    older.showModal();
    try {
      el.fullscreen = true;
      await el.updateComplete;
      if (!reflects) return;
      const carrier = el.shadowRoot!.querySelector<Described>('[data-native-modal-carrier]');
      if (!carrier) return;
      await waitUntil(() => describedIds(carrier).join() === 'carrier-note', 'carrier described');
      expect(describedIds(part(el, 'base'))).to.deep.equal([]);
    } finally {
      el.fullscreen = false;
      await el.updateComplete;
      if (older.open) older.close();
    }
  });

  it('survives hostile views arrays and keeps omittedViews in step with a re-entrant write', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget></lr-widget>`);
    const throwingLength = new Proxy([{ viewId: 'a', label: 'A' }], {
      get(target, key, receiver) {
        if (key === 'length' || key === 'slice') throw new Error('hostile');
        return Reflect.get(target, key, receiver);
      },
    });
    expect(() => { el.views = throwingLength as unknown as LyraWidgetView[]; }).not.to.throw();
    await el.updateComplete;
    expect(el.views.map((view) => view.viewId)).to.deep.equal(['a']);

    const opaqueLength = new Proxy([{ viewId: 'a', label: 'A' }], {
      get(target, key, receiver) {
        if (key === 'length' || key === 'slice') throw new Error('hostile');
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('hostile');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect(() => { el.views = opaqueLength as unknown as LyraWidgetView[]; }).not.to.throw();
    await el.updateComplete;
    expect(el.views.map((view) => view.viewId)).to.deep.equal([]);

    const throwingIndex = new Proxy([{ viewId: 'a' }, { viewId: 'b' }], {
      get(target, key, receiver) {
        if (key === '0') throw new Error('hostile');
        return Reflect.get(target, key, receiver);
      },
    });
    el.views = throwingIndex as unknown as LyraWidgetView[];
    await el.updateComplete;
    expect(el.views.map((view) => view.viewId)).to.deep.equal(['b']);

    const oversized = Array.from({ length: 260 }, (_, index) => ({ viewId: `v${index}` }));
    let reentered = false;
    const reentrant = [{
      get viewId(): string {
        if (!reentered) {
          reentered = true;
          el.views = oversized;
        }
        return 'outer';
      },
    }];
    el.views = reentrant as unknown as LyraWidgetView[];
    await el.updateComplete;
    // The nested write is the newer one, so it wins; its views and omission count stay paired.
    expect([el.views.length, el.omittedViews]).to.deep.equal([256, 4]);
  });

  it('re-measures the actions row when an action is added while the row is already populated', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget label="W" style="inline-size: 260px"
      ><button slot="actions">One</button></lr-widget
    >`);
    await el.updateComplete;
    const actions = part(el, 'actions');
    expect(actions.hasAttribute('data-scroll-overflow')).to.equal(false);
    for (let index = 0; index < 8; index += 1) {
      const button = document.createElement('button');
      button.slot = 'actions';
      button.textContent = `Action number ${index}`;
      el.append(button);
    }
    await waitUntil(() => actions.hasAttribute('data-scroll-overflow'), 'overflow detected after slotchange');
  });

  it('stops observing an element re-slotted out of the actions row', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget label="W" style="inline-size: 260px"
      ><button slot="actions">One</button><button slot="actions" id="moved">Two</button></lr-widget
    >`);
    await el.updateComplete;
    const moved = el.querySelector<HTMLElement>('#moved')!;
    const unobserved = new Set<Element>();
    const prototype = window.ResizeObserver.prototype;
    const originalUnobserve = prototype.unobserve;
    prototype.unobserve = function (this: ResizeObserver, target: Element) {
      unobserved.add(target);
      return originalUnobserve.call(this, target);
    };
    try {
      moved.slot = 'sublabel';
      await waitUntil(() => unobserved.has(moved), 'the re-slotted element is no longer observed');
    } finally {
      prototype.unobserve = originalUnobserve;
    }
  });

  it('re-runs the native carrier choice when a fullscreen widget is reparented out of a native modal', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <dialog><button>Other</button></dialog>
      <lr-widget expandable label="Panel"><button>Inside</button></lr-widget>
      <section></section>
    </div>`);
    const other = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    other.showModal();
    try {
      el.fullscreen = true;
      await el.updateComplete;
      const carrierBefore = el.shadowRoot!.querySelector('[data-native-modal-carrier]');
      other.close();
      wrapper.querySelector('section')!.append(el);
      await el.updateComplete;
      await el.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const carrierAfter = el.shadowRoot!.querySelector('[data-native-modal-carrier]');
      // A carrier chosen while another native modal was open is re-evaluated by the reconnect:
      // with no native modal left, the base owns the dialog role again.
      expect([carrierBefore !== null, carrierAfter === null, part(el, 'base').getAttribute('role')])
        .to.deep.equal([true, true, 'dialog']);
    } finally {
      el.fullscreen = false;
      await el.updateComplete;
      if (other.open) other.close();
    }
  });

  it('commits no collapse after a request listener detaches the widget', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div
      ><lr-widget collapsible label="Panel" storage-key="hardening-detach">Body</lr-widget></div
    >`);
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    localStorage.removeItem('lr-widget:hardening-detach');
    let toggles = 0;
    el.addEventListener('lr-toggle-request', () => el.remove());
    el.addEventListener('lr-toggle', () => toggles++);
    try {
      part(el, 'collapse-button').click();
      expect([el.collapsed, toggles]).to.deep.equal([false, 0]);
      expect(localStorage.getItem('lr-widget:hardening-detach')).to.equal(null);
    } finally {
      localStorage.removeItem('lr-widget:hardening-detach');
    }
  });

  it('renders no heading for a blank label or a label slot with no accessible text', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget heading-level="2" label="   ">Body</lr-widget>`);
    expect(part(el, 'label').getAttribute('role')).to.equal(null);
    el.label = 'Sales';
    await el.updateComplete;
    expect(part(el, 'label').getAttribute('role')).to.equal('heading');

    const slotted = await fixture<LyraWidget>(html`<lr-widget heading-level="2"
      ><span slot="label" aria-hidden="true">Hidden</span>Body</lr-widget
    >`);
    await slotted.updateComplete;
    expect(part(slotted, 'label').getAttribute('role')).to.equal(null);
    const blank = await fixture<LyraWidget>(html`<lr-widget heading-level="2"
      ><span slot="label">  </span>Body</lr-widget
    >`);
    await blank.updateComplete;
    expect(part(blank, 'label').getAttribute('role')).to.equal(null);
    const named = await fixture<LyraWidget>(html`<lr-widget heading-level="2"
      ><span slot="label">Revenue</span>Body</lr-widget
    >`);
    await named.updateComplete;
    expect(part(named, 'label').getAttribute('role')).to.equal('heading');
  });

  it('normalizes size on attribute removal and invalid writes', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget size="s">Body</lr-widget>`);
    el.removeAttribute('size');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    el.size = 'huge' as LyraWidget['size'];
    await el.updateComplete;
    expect([el.size, el.getAttribute('size')]).to.deep.equal(['m', null]);
    el.size = 'l';
    await el.updateComplete;
    el.size = 'huge' as LyraWidget['size'];
    await el.updateComplete;
    expect([el.size, el.getAttribute('size')]).to.deep.equal(['m', 'm']);
    el.setAttribute('size', 'bogus');
    await el.updateComplete;
    expect([el.size, el.getAttribute('size')]).to.deep.equal(['m', 'm']);
    el.size = 'small';
    await el.updateComplete;
    expect([el.size, el.getAttribute('size')]).to.deep.equal(['small', 'small']);
  });

  it('renders no template whitespace under an inherited preserving white-space', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"
      ><lr-widget label="W" collapsible expandable
        ><button slot="actions">Act</button><span slot="view-a">A</span><span slot="view-b">B</span></lr-widget
      ></div
    >`);
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    el.views = [{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }];
    await el.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
    el.views = [];
    await el.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
  });
});
