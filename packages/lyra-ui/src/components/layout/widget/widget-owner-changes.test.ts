import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraWidget } from './widget.class.js';
import '../../lr-widget.js';

type Described = Element & { ariaDescribedByElements?: readonly Element[] | null };
const reflects = Reflect.has(Element.prototype, 'ariaDescribedByElements');
const described = (el: LyraWidget): string[] => {
  const dialog = el.shadowRoot!.querySelector<Described>('[part="base"][role="dialog"], [data-native-modal-carrier]');
  return Array.from(dialog?.ariaDescribedByElements ?? []).map(target => target.id);
};

describe('lr-widget owner changes', () => {
  it('stops describing the fullscreen dialog when aria-describedby is removed, and resumes when it returns', async function () {
    if (!reflects) this.skip();
    const wrapper = await fixture<HTMLElement>(html`<div><p id="widget-note">Note</p>
      <lr-widget expandable label="W" aria-describedby="widget-note" fullscreen>Body</lr-widget></div>`);
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    try {
      await waitUntil(() => described(el).join() === 'widget-note');
      el.removeAttribute('aria-describedby');
      await el.updateComplete;
      await waitUntil(() => described(el).length === 0);
      el.setAttribute('aria-describedby', 'widget-note');
      await el.updateComplete;
      await waitUntil(() => described(el).join() === 'widget-note');
    } finally {
      el.fullscreen = false;
      await el.updateComplete;
    }
  });

  it('describes the fullscreen dialog from the document it was adopted into', async function () {
    if (!reflects) this.skip();
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Destination"></iframe>`);
    const destination = frame.contentDocument!;
    destination.body.innerHTML = '<p id="frame-note">Frame note</p>';
    const el = await fixture<LyraWidget>(html`<lr-widget expandable label="W" aria-describedby="frame-note">Body</lr-widget>`);
    try {
      destination.body.append(destination.adoptNode(el));
      el.fullscreen = true;
      await el.updateComplete;
      await waitUntil(() => described(el).join() === 'frame-note');
    } finally {
      el.fullscreen = false;
      await el.updateComplete;
      el.remove();
    }
  });

  it('commits no collapse when its request listener moves the widget elsewhere', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><section></section><lr-widget collapsible label="W">Body</lr-widget></div>`);
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    let toggles = 0;
    el.addEventListener('lr-toggle', () => { toggles += 1; });
    el.addEventListener('lr-toggle-request', () => { wrapper.querySelector('section')!.append(el); }, { once: true });
    const button = () => el.shadowRoot!.querySelector<HTMLElement>('[part="collapse-button"]')!;
    button().click();
    await el.updateComplete;
    expect([el.collapsed, toggles]).to.deep.equal([false, 0]);
    button().click();
    expect([el.collapsed, toggles]).to.deep.equal([true, 1]);
  });

  it('keeps header rows and label current while actions, views and the document change', async () => {
    const views = [{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }];
    const el = await fixture<LyraWidget>(html`<lr-widget expandable collapsible .views=${views}>
      <span slot="label">Revenue</span><button slot="actions">One</button><button slot="actions">Two</button></lr-widget>`);
    const action = () => el.querySelector<HTMLElement>('[slot="actions"]');
    const button = (part: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    el.querySelector('[slot="label"]')!.textContent = 'Costs';
    await waitUntil(() => button('collapse-button').getAttribute('aria-label')!.includes('Costs'));
    action()!.remove();
    await nextFrame();
    action()!.remove();
    el.views = [];
    await el.updateComplete;
    await nextFrame();
    // A change withdrawn before its queued measurement runs.
    el.views = views;
    el.append(Object.assign(document.createElement('button'), { slot: 'actions', textContent: 'Three' }));
    await el.updateComplete;
    el.views = [];
    action()!.remove();
    await el.updateComplete;
    el.views = views;
    await el.updateComplete;
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Destination"></iframe>`);
    el.append(Object.assign(document.createElement('button'), { slot: 'actions', textContent: 'Four' }));
    await el.updateComplete;
    expect(el.views.length, 'before adoption').to.equal(2);
    frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
    await el.updateComplete;
    expect(el.views.map((view) => view.viewId)).to.deep.equal(['a', 'b']);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="view-toggle"]').length === 2);
    el.collapsed = true;
    await nextFrame();
    expect(el.collapsed).to.equal(true);
    el.remove();
  });
});
