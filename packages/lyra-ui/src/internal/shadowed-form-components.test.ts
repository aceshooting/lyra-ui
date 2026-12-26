import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-action-bar.js';
import '../components/lr-animation.js';
import '../components/lr-app-rail.js';
import '../components/lr-button.js';
import '../components/lr-card.js';
import '../components/lr-carousel.js';
import '../components/lr-code-block.js';
import '../components/lr-combobox.js';
import '../components/lr-details.js';
import '../components/lr-dialog.js';
import '../components/lr-drawer.js';
import '../components/lr-dropdown.js';
import '../components/lr-input.js';
import '../components/lr-lite-chart.js';
import '../components/lr-map-anchor.js';
import '../components/lr-message-actions.js';
import '../components/lr-option.js';
import '../components/lr-popover.js';
import '../components/lr-rich-text-editor.js';
import '../components/lr-section-nav.js';
import '../components/lr-select.js';
import '../components/lr-selection-toolbar.js';
import '../components/lr-table.js';
import '../components/lr-timeline.js';
import '../components/lr-timeline-item.js';
import '../components/lr-tooltip.js';
import '../components/lr-tree.js';
import '../components/lr-tree-item.js';
import { place } from './positioner.js';
import { inheritedPreference } from './preferences.js';

/** Properties of a form that walks and lookups read. A control with such a name hides the property. */
const WALKED = ['parentNode', 'parentElement', 'assignedSlot'];
const NAMES = [
  ...WALKED, 'localName', 'nodeType', 'children', 'childNodes', 'firstChild', 'firstElementChild', 'lastElementChild',
  'nextSibling', 'nextElementSibling', 'previousElementSibling', 'getRootNode', 'ownerDocument', 'isConnected',
  'getAttribute', 'hasAttribute', 'matches', 'closest', 'querySelector', 'querySelectorAll', 'textContent',
  // Twice: `form.shadowRoot` is then a list of controls and not one element.
  'shadowRoot', 'shadowRoot',
];

/** Adds the controls to `form`. A walk that enters one through a hidden property would never end, so
 *  reading that property of the control throws. */
function shadow(form: HTMLFormElement, names = NAMES): HTMLFormElement {
  for (const name of names) {
    const control = Object.assign(document.createElement('input'), { type: 'radio', name });
    control.setAttribute('aria-label', name);
    if (WALKED.includes(name)) {
      Object.defineProperty(control, name, { get() { throw new Error(`walked into the control named ${name}`); } });
    }
    form.append(control);
  }
  return form;
}

function shadowedForm(slot = '', names = NAMES): HTMLFormElement {
  const form = document.createElement('form');
  if (slot) form.slot = slot;
  const text = document.createElement('p');
  text.textContent = 'Form text';
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Continue' });
  form.append(text, button);
  return shadow(form, names);
}

type Host = HTMLElement & { updateComplete: Promise<unknown>; open?: boolean };

describe('components and a form whose controls are named after DOM properties', () => {
  let errors: string[];
  const onError = (event: ErrorEvent): void => { errors.push(event.message); };
  const onRejection = (event: PromiseRejectionEvent): void => { errors.push(String(event.reason)); };
  beforeEach(() => {
    errors = [];
    addEventListener('error', onError);
    addEventListener('unhandledrejection', onRejection);
  });
  afterEach(() => {
    removeEventListener('error', onError);
    removeEventListener('unhandledrejection', onRejection);
  });

  async function settled(host: Host): Promise<void> {
    await host.updateComplete;
    // wait-reason: observers and scheduled measurements report an error only through `window`.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(errors).to.deep.equal([]);
  }

  const inside: Record<string, TemplateResult> = {
    'lr-button': html`<lr-button>Save</lr-button>`,
    'lr-input': html`<lr-input label="Name"></lr-input>`,
    'lr-select': html`<lr-select label="Size"><lr-option value="s">Small</lr-option></lr-select>`,
    'lr-combobox': html`<lr-combobox label="Size"><lr-option value="s">Small</lr-option></lr-combobox>`,
    'lr-animation': html`<lr-animation name="fadeIn"><span>Moves</span></lr-animation>`,
    'lr-carousel': html`<lr-carousel><div>One</div><div>Two</div></lr-carousel>`,
    'lr-lite-chart': html`<lr-lite-chart sync-group="shadowed" .labels=${['A']} .datasets=${[{ label: 'B', data: [1] }]}></lr-lite-chart>`,
    'lr-map-anchor': html`<lr-map-anchor>Anchor</lr-map-anchor>`,
    'lr-table': html`<lr-table aria-label="T" .columns=${[{ key: 'a', label: 'A', cell: () => 'x' }]} .rows=${[{ a: 1 }]}></lr-table>`,
    'lr-tree': html`<lr-tree label="Tree"><lr-tree-item>One</lr-tree-item></lr-tree>`,
    'lr-dialog': html`<lr-dialog label="Dialog" open><p>Text</p></lr-dialog>`,
    'lr-popover': html`<lr-popover open><button slot="trigger">Open</button><p>Text</p></lr-popover>`,
  };
  for (const [name, template] of Object.entries(inside)) {
    it(`connects ${name} inside the form`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      const form = shadow(document.createElement('form'));
      wrapper.append(form);
      const source = await fixture<HTMLElement>(html`<div>${template}</div>`);
      const host = source.querySelector<Host>(name)!;
      form.append(host);
      await settled(host);
      host.dispatchEvent(new FocusEvent('blur'));
      form.dispatchEvent(new Event('scroll'));
      host.remove();
      await settled(host);
    });
  }

  const around: Record<string, { host: TemplateResult; slot?: string; names?: string[]; act?: (host: Host, form: HTMLFormElement) => unknown }> = {
    'lr-card': { host: html`<lr-card></lr-card>` },
    'lr-details': { host: html`<lr-details summary="More" open></lr-details>` },
    'lr-dialog': { host: html`<lr-dialog label="Dialog"></lr-dialog>`, act: (host) => { host.open = true; } },
    'lr-drawer': { host: html`<lr-drawer label="Drawer"></lr-drawer>`, act: (host) => { host.open = true; } },
    'lr-popover': { host: html`<lr-popover><button slot="trigger">Open</button></lr-popover>`, act: (host) => { host.open = true; } },
    'lr-dropdown': { host: html`<lr-dropdown><button slot="trigger">Open</button></lr-dropdown>`, act: (host) => { host.open = true; } },
    // The positioning engine itself reads the parents of its anchor as plain properties.
    'lr-tooltip': { host: html`<lr-tooltip content="Help"></lr-tooltip>`, slot: 'trigger', names: NAMES.filter((name) => !WALKED.includes(name)), act: (host) => { host.open = true; } },
    'lr-action-bar': { host: html`<lr-action-bar open count="1"></lr-action-bar>` },
    'lr-message-actions': { host: html`<lr-message-actions></lr-message-actions>` },
    'lr-selection-toolbar': { host: html`<lr-selection-toolbar open text="Text"></lr-selection-toolbar>`, slot: 'actions' },
    'lr-rich-text-editor': { host: html`<lr-rich-text-editor label="Text"></lr-rich-text-editor>`, slot: 'toolbar-start' },
    'lr-app-rail': {
      host: html`<lr-app-rail label="Main"></lr-app-rail>`,
      act: (host, form) => {
        // The narrow layout's own click handler, without the viewport change that opens the overlay.
        const rail = host as unknown as { mobileOverlay: object; onNavItemClick(event: unknown): void };
        Object.defineProperty(rail.mobileOverlay, 'active', { configurable: true, value: true });
        rail.onNavItemClick({ composedPath: () => [buttonOf(form), form, host], currentTarget: host });
        Reflect.deleteProperty(rail.mobileOverlay, 'active');
      },
    },
    'lr-table': {
      host: html`<lr-table aria-label="T" .columns=${[{ key: 'a', label: 'A', cell: () => 'x' }]} .rows=${[]}></lr-table>`,
      slot: 'empty',
      act: (_host, form) => { buttonOf(form).click(); },
    },
    'lr-code-block': {
      host: html`<lr-code-block>let a = 1;</lr-code-block>`,
      slot: 'header-actions',
      act: (_host, form) => { form.append('more'); },
    },
    'lr-tree': { host: html`<lr-tree label="Tree"></lr-tree>`, act: (_host, form) => { form.toggleAttribute('inert'); } },
  };
  for (const [name, { host: template, slot, names, act }] of Object.entries(around)) {
    it(`renders ${name} around the form`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>${template}</div>`);
      const host = wrapper.querySelector<Host>(name)!;
      const form = shadowedForm(slot, names);
      host.append(form);
      await settled(host);
      await act?.(host, form);
      await settled(host);
      form.append('Later text');
      form.toggleAttribute('hidden', true);
      await settled(host);
    });
  }

  it('describes a tooltip trigger by a form in the tooltip', async () => {
    const tooltip = await fixture<Host>(html`<lr-tooltip open><button slot="trigger">Help</button></lr-tooltip>`);
    tooltip.append(shadowedForm());
    await settled(tooltip);
  });

  it('keeps the tree items behind the form', async () => {
    const tree = await fixture<Host>(html`<lr-tree label="Tree"><lr-tree-item expanded id="parent">Parent</lr-tree-item></lr-tree>`);
    const parent = tree.querySelector<Host & { getChildrenItems(): Element[] }>('#parent')!;
    const child = document.createElement('lr-tree-item');
    child.textContent = 'Child';
    parent.append(shadowedForm(), child);
    const last = document.createElement('lr-tree-item');
    last.textContent = 'Last';
    tree.append(shadowedForm(), last);
    await settled(tree);
    expect(parent.getChildrenItems().length).to.equal(1);
    await waitUntil(() => last.getAttribute('aria-setsize') === '2');
  });

  it('finds the timeline items behind the form', async () => {
    const timeline = document.createElement('lr-timeline') as Host;
    timeline.append(shadowedForm(), document.createElement('lr-timeline-item'));
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    wrapper.append(timeline);
    await settled(timeline);
    expect((timeline as unknown as { cachedTimelineItems: Element[] }).cachedTimelineItems.length).to.equal(1);
  });

  it('opens the details around and inside the form from a section link', async () => {
    const page = await fixture<HTMLElement>(html`<div id="shadowed-sections">
      <lr-section-nav for="shadowed-sections" selector=".target"></lr-section-nav>
      <details id="outer"><summary>Outer</summary></details></div>`);
    const form = shadowedForm();
    const inner = document.createElement('details');
    inner.innerHTML = '<summary>Inner</summary><h3 class="target">Target</h3>';
    form.append(inner);
    page.querySelector('#outer')!.append(form);
    const nav = page.querySelector<Host>('lr-section-nav')!;
    await waitUntil(() => nav.shadowRoot!.querySelector('a') !== null);
    nav.shadowRoot!.querySelector('a')!.click();
    expect(page.querySelector<HTMLDetailsElement>('#outer')!.open).to.equal(true);
    expect(inner.open).to.equal(true);
    await settled(nav);
  });

  it('reads an inherited preference through the form', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div data-p="on"></div>`);
    const form = shadowedForm();
    wrapper.append(form);
    expect(inheritedPreference(buttonOf(form), 'data-p', 'on')).to.equal('on');
    Element.prototype.setAttribute.call(form, 'data-p', 'system');
    expect(inheritedPreference(buttonOf(form), 'data-p', 'on')).to.equal('system');
  });

  it('places a fixed popup in a form that contains it', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button>Anchor</button></div>`);
    // The positioning engine itself reads parents and assigned slots as plain properties.
    const form = shadowedForm('', ['shadowRoot', 'shadowRoot']);
    form.style.cssText = 'display: inline; filter: blur(0);';
    const popup = document.createElement('div');
    popup.style.cssText = 'position: fixed; inline-size: 40px; block-size: 20px;';
    form.append(popup);
    wrapper.append(form);
    const stop = place(wrapper.querySelector('button')!, popup, { placement: 'bottom' });
    await waitUntil(() => popup.style.left !== '' || errors.length > 0);
    stop();
    expect(errors).to.deep.equal([]);
  });
});

function buttonOf(form: HTMLFormElement): HTMLButtonElement {
  return Element.prototype.querySelector.call(form, 'button') as HTMLButtonElement;
}
