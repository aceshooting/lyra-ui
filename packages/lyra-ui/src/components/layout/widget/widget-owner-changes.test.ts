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

  it('restores persisted collapsed state after SSR hydration without overwriting stored metadata', async () => {
    const key = 'widget-ssr-hydrate-restore-test';
    const fullKey = `lr-widget:${key}`;
    localStorage.setItem(fullKey, JSON.stringify({ collapsed: true, marker: 'preserved' }));
    try {
      const holder = await fixture<HTMLDivElement & { setHTMLUnsafe(value: string): void }>(html`<div></div>`);
      holder.setHTMLUnsafe(`<lr-widget collapsible storage-key="${key}"><template shadowrootmode="open"></template>Body</lr-widget>`);
      const el = holder.firstElementChild as LyraWidget;
      await waitUntil(() => el.collapsed === true, 'post-hydration seed restores persisted collapsed state');
      await el.updateComplete;
      const afterRestore = JSON.parse(localStorage.getItem(fullKey) ?? '{}') as { collapsed?: boolean; marker?: string };
      expect(afterRestore).to.deep.equal({ collapsed: true, marker: 'preserved' });

      el.collapsed = false;
      await el.updateComplete;
      const afterToggle = JSON.parse(localStorage.getItem(fullKey) ?? '{}') as { collapsed?: boolean; marker?: string };
      expect(afterToggle).to.deep.equal({ collapsed: false });
    } finally {
      localStorage.removeItem(fullKey);
    }
  });

  it('cancels queued header overflow syncs when actions, views, or connections change mid-cycle', async () => {
    const views = [{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }];
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <section id="host-a"><lr-widget label="Initial" .views=${views}><button id="act" slot="actions">One</button>Body</lr-widget></section>
      <section id="host-b"></section>
    </div>`);
    const hostA = wrapper.querySelector<HTMLElement>('#host-a')!;
    const hostB = wrapper.querySelector<HTMLElement>('#host-b')!;
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    await el.updateComplete;

    // Queue a Lit update first, then reparent so connectedCallback schedules microtask overflow syncs
    // behind the Lit update, then drop both actions and views before the Lit update runs.
    el.label = 'Updated';
    hostB.append(el);
    el.querySelector('#act')!.remove();
    el.views = [];
    await el.updateComplete;
    await nextFrame();
    expect(el.label).to.equal('Updated');
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!.hidden).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="view-toggle"]').length).to.equal(0);

    // Re-add views and action; re-slotting the action out after queueing a header update lets
    // slotchange cancel the actions overflow microtask before it flushes.
    const action = Object.assign(document.createElement('button'), { slot: 'actions', textContent: 'Two' });
    el.append(action);
    el.views = views;
    await el.updateComplete;
    await nextFrame();
    el.label = 'Reslotted';
    action.removeAttribute('slot');
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!.hidden).to.equal(true);

    // Reparent queues a view-toggles flush ahead of a subsequent update; clearing views synchronously
    // makes the flush bail cleanly, and immediate disconnect cancels a pending flush.
    hostA.append(el);
    el.views = [];
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelectorAll('[part="view-toggle"]').length).to.equal(0);

    el.views = views;
    await el.updateComplete;
    hostB.append(el);
    el.remove();
    await nextFrame();
    expect(el.isConnected).to.equal(false);

    // Direct cross-document append keeps isConnected true during adoptedCallback with active views.
    hostA.append(el);
    await el.updateComplete;
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Connected adoption"></iframe>`);
    try {
      frame.contentDocument!.body.append(el);
      await el.updateComplete;
      expect(el.ownerDocument === frame.contentDocument).to.equal(true);
      expect(el.shadowRoot!.querySelectorAll('[part="view-toggle"]').length).to.equal(2);
    } finally {
      el.remove();
    }
  });

  it('rebinds host description cleanly across rapid reparenting out of a native modal dialog', async function () {
    if (!reflects) this.skip();
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <p id="rapid-note">Rapid note</p>
      <dialog><lr-widget expandable label="W" aria-describedby="rapid-note" fullscreen>Body</lr-widget></dialog>
      <section id="staging"></section>
    </div>`);
    const dialog = wrapper.querySelector('dialog')!;
    const staging = wrapper.querySelector('#staging')!;
    const el = wrapper.querySelector<LyraWidget>('lr-widget')!;
    dialog.showModal();
    try {
      await el.updateComplete;
      await waitUntil(() => described(el).join() === 'rapid-note');
      // First move prepares the native carrier (not yet rendered); second synchronous move runs
      // HostDescriptionController.hostConnected while the carrier element is not yet in shadow DOM.
      wrapper.append(el);
      staging.append(el);
      await el.updateComplete;
      await waitUntil(() =>
        Boolean(el.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')?.matches(':modal')) &&
        described(el).join() === 'rapid-note',
      );
      expect(described(el)).to.deep.equal(['rapid-note']);
    } finally {
      el.fullscreen = false;
      await el.updateComplete;
      dialog.close();
    }
  });
});
