import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { html as litHtml } from 'lit';
import { LyraElement } from './lyra-element.js';
import { defineElement } from './prefix.js';
import { SlottedOverlayController } from './slotted-overlay-controller.js';
import '../components/lr-color-picker.js';
import '../components/lr-date-input.js';
import '../components/lr-select.js';
import '../components/lr-option.js';

class SlottedOverlayProbe extends LyraElement {
  readonly overlay = new SlottedOverlayController(this, () => this.renderRoot.querySelector('slot'));

  override render() {
    return litHtml`<slot></slot>`;
  }
}
defineElement('slotted-overlay-probe', SlottedOverlayProbe);

interface OpenableSurface extends HTMLElement {
  show(): void | Promise<void>;
  hide(): void | Promise<void>;
}

for (const [name, markup] of [
  ['lr-color-picker', html`<lr-color-picker></lr-color-picker>`],
  ['lr-date-input', html`<lr-date-input></lr-date-input>`],
  ['lr-select', html`<lr-select><lr-option value="a">Alpha</lr-option></lr-select>`],
] as const) {
  it(`keeps its slot revealed while a slotted ${name} panel is open`, async () => {
    const host = await fixture<SlottedOverlayProbe>(
      html`<lr-slotted-overlay-probe>${markup}</lr-slotted-overlay-probe>`,
    );
    const surface = host.firstElementChild as OpenableSurface;
    await (surface as unknown as LyraElement).updateComplete;
    expect(host.overlay.open).to.equal(false);
    await surface.show();
    await waitUntil(() => host.overlay.open, `an open ${name} is tracked`);
    await surface.hide();
    await waitUntil(() => !host.overlay.open, `a closed ${name} is released`);
  });
}

it('drops a settled read queued by a previous mount', async () => {
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const overlay = document.createElement('lr-export-button');
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  host.append(overlay);
  const parent = host.parentNode!;
  try {
    overlay.dispatchEvent(new Event('lr-show', { bubbles: true, composed: true }));
    document.body.append(overlay);
    host.remove();
    parent.append(host);
    await Promise.resolve();
    await host.updateComplete;
    expect(host.overlay.open).to.equal(false);
  } finally {
    overlay.remove();
  }
});

it('reconciles an already-open anchored overlay inside an open shadow root of a slotted child', async () => {
  const wrapper = document.createElement('div');
  const shadow = wrapper.attachShadow({ mode: 'open' });
  const inner = document.createElement('div');
  const overlay = document.createElement('lr-export-button');
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  inner.append(overlay);
  shadow.append(inner);

  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const parent = host.parentNode!;
  host.append(wrapper);
  // Disconnect and reconnect host so #reconcile() runs against the slotted shadow subtree.
  host.remove();
  parent.append(host);
  await host.updateComplete;
  expect(host.overlay.open).to.equal(true);
});
