import { expect, fixture, html as fixtureHtml } from '@open-wc/testing';
import { LitElement, html } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { createPreviewDisclosure } from './preview-disclosure-controller.js';

class PreviewHost extends LitElement {
  @property({ type: Boolean }) content = true;
  @state() popoverOpen = false;
  @query('[part="base"]') private buttonEl?: HTMLButtonElement;
  @query('[part="popover"]') private popoverEl?: HTMLElement;
  readonly preview = createPreviewDisclosure(this, {
    button: () => this.buttonEl,
    panel: () => this.popoverEl,
    hasContent: () => this.content,
    isOpen: () => this.popoverOpen,
    setOpen: (open) => { this.popoverOpen = open; },
    hideDelayMs: 10,
  });

  protected override render() {
    return html`<button part="base" @pointerenter=${() => this.preview.pointerEnter()} @pointerleave=${() => this.preview.pointerLeave()}
      @focusin=${(event: FocusEvent) => this.preview.focusIn(event)} @focusout=${() => this.preview.focusOut()}
      >Cite</button><div part="popover" ?hidden=${!this.popoverOpen}>Preview</div>`;
  }
}
customElements.define('h3c-preview-host', PreviewHost);

const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

describe('createPreviewDisclosure', () => {
  it('registers the anchored overlay once the open state renders and releases it on close', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    el.preview.pointerEnter();
    await el.updateComplete;
    expect(el.popoverOpen).to.equal(true);
    escape();
    await el.updateComplete;
    expect(el.popoverOpen, 'Escape reached the registered overlay').to.equal(false);
    el.requestUpdate();
    await el.updateComplete;
    escape();
    expect(el.popoverOpen).to.equal(false);
  });

  it('closes an open preview whose content emptied before the next render', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    el.preview.pointerEnter();
    await el.updateComplete;
    el.content = false;
    await el.updateComplete;
    expect(el.popoverOpen).to.equal(false);
    el.preview.pointerEnter();
    await el.updateComplete;
    expect(el.popoverOpen, 'no content, no preview').to.equal(false);
  });

  it('closes on disconnect and opens again after reconnect', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    const parent = el.parentElement!;
    el.preview.pointerEnter();
    await el.updateComplete;
    el.remove();
    expect(el.popoverOpen).to.equal(false);
    parent.append(el);
    await el.updateComplete;
    el.preview.pointerEnter();
    await el.updateComplete;
    expect(el.popoverOpen).to.equal(true);
    escape();
    await el.updateComplete;
    expect(el.popoverOpen).to.equal(false);
  });
});

describe('createPreviewDisclosure Escape routing', () => {
  it('leaves a modified or already-handled Escape to the application', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    el.preview.pointerEnter();
    await el.updateComplete;
    const chord = new KeyboardEvent('keydown', { key: 'Escape', ctrlKey: true, cancelable: true });
    const handled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handled.preventDefault();
    expect([el.preview.handleEscape(chord), chord.defaultPrevented, el.preview.handleEscape(handled)])
      .to.deep.equal([false, false, false]);
    expect(el.popoverOpen).to.equal(true);
    expect(el.preview.handleEscape(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))).to.equal(true);
    expect(el.popoverOpen).to.equal(false);
  });

  it('ignores show() and syncOpen() while the host is disconnected', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    await el.updateComplete;
    el.remove();

    // Pointer hover while disconnected must not open the preview.
    el.preview.pointerEnter();
    expect(el.popoverOpen).to.equal(false);

    // Direct syncOpen() on a disconnected host with open state must not register an overlay.
    el.popoverOpen = true;
    el.preview.syncOpen();
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(esc);
    expect(esc.defaultPrevented, 'disconnected syncOpen must not register on the document overlay stack').to.equal(false);
    expect(el.popoverOpen).to.equal(true);
  });
});

describe('createPreviewDisclosure across a detached interval', () => {
  it('does not keep hover ownership taken while detached', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    const parent = el.parentElement!;
    const button = el.renderRoot.querySelector('button')!;
    el.remove();
    el.preview.pointerEnter();
    parent.append(el);
    await el.updateComplete;
    await focusByKeyboard(button);
    expect(el.popoverOpen, 'keyboard focus opens the preview').to.equal(true);
    button.blur();
    expect(el.popoverOpen, 'nothing holds the preview open after blur').to.equal(false);
  });

  it('does not keep focus ownership taken while detached', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    const parent = el.parentElement!;
    const outside = document.createElement('button');
    parent.append(outside);
    el.remove();
    // Focus inside a detached host never counts as keyboard focus, so a focused connected element
    // supplies the event.
    outside.addEventListener('focusin', (event) => el.preview.focusIn(event), { once: true });
    await focusByKeyboard(outside);
    outside.blur();
    parent.append(el);
    await el.updateComplete;
    el.preview.pointerEnter();
    expect(el.popoverOpen).to.equal(true);
    el.preview.pointerLeave();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(el.popoverOpen, 'nothing holds the preview open after the pointer leaves').to.equal(false);
  });

  it('registers the overlay on reconnect when the open state rendered while detached', async () => {
    const el = await fixture<PreviewHost>(fixtureHtml`<h3c-preview-host></h3c-preview-host>`);
    const parent = el.parentElement!;
    el.remove();
    await el.updateComplete;
    el.popoverOpen = true;
    await el.updateComplete;
    parent.append(el);
    await el.updateComplete;
    expect(el.popoverOpen).to.equal(true);
    escape();
    expect(el.popoverOpen, 'Escape reached the overlay').to.equal(false);
  });
});
