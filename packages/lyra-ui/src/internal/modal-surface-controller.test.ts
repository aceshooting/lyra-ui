import { expect, fixture, html as fixtureHtml, waitUntil } from '@open-wc/testing';
import { pageOverflow } from '../../test/scroll-lock-state.js';
import { LitElement, html, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { ModalSurfaceController } from './modal-surface-controller.js';
import { NativeModalCarrier } from './native-modal-carrier.js';
import { activateOverlay, type OverlayHandle } from './overlay-manager.js';

class ModalHost extends LitElement {
  @property({ type: Boolean }) open = false;
  overlay?: OverlayHandle;
  activations = 0;
  private readonly carrier = new NativeModalCarrier(this, { onCancel: () => undefined, onUnexpectedClose: () => undefined });
  readonly surface = new ModalSurfaceController(this, this.carrier);

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('open')) return;
    if (this.open) this.surface.open(() => this.activate());
    else if (changed.get('open') === true) {
      this.surface.close(this.overlay !== undefined, () => { this.overlay?.deactivate(); this.overlay = undefined; }, () => !this.open);
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (this.open) this.surface.show();
    if (changed.has('open') && this.open) this.overlay?.focusInitial();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.surface.reconnect({ isOpen: () => this.open, overlay: () => this.overlay, activate: () => this.activate() });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.surface.disconnect();
    this.overlay?.suspend();
  }

  activate(): void {
    this.activations += 1;
    this.overlay = activateOverlay({
      host: this,
      panel: () => this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
      onEscape: () => { this.open = false; },
      lockScroll: true,
      suspendWhenUnrendered: true,
    });
  }

  protected override render() {
    return this.open ? html`<div part="panel"><button id="first">First</button></div>` : html``;
  }
}
customElements.define('h3c-modal-host', ModalHost);

const focusedId = (host: ModalHost) => (host.shadowRoot?.activeElement as HTMLElement | null)?.id ?? null;
const presented = (host: ModalHost) => host.matches(':popover-open');

describe('ModalSurfaceController.reconnect', () => {
  it('resumes the trap, restores focus before the update and presents again after it', async () => {
    const host = await fixture<ModalHost>(fixtureHtml`<h3c-modal-host open></h3c-modal-host>`);
    await host.updateComplete;
    expect([focusedId(host), presented(host), host.activations]).to.deep.equal(['first', true, 1]);
    const target = document.createElement('div');
    document.body.append(target);
    try {
      target.append(host);
      expect(focusedId(host), 'focus before the update').to.equal('first');
      expect(pageOverflow()).to.equal('hidden');
      await host.updateComplete;
      expect([focusedId(host), presented(host), host.activations]).to.deep.equal(['first', true, 1]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await host.updateComplete;
      expect([host.open, pageOverflow()]).to.deep.equal([false, '']);
    } finally {
      target.remove();
    }
  });

  it('activates a fresh overlay when the suspended handle is gone', async () => {
    const host = await fixture<ModalHost>(fixtureHtml`<h3c-modal-host open></h3c-modal-host>`);
    await host.updateComplete;
    const target = document.createElement('div');
    document.body.append(target);
    try {
      host.remove();
      host.overlay?.deactivate();
      host.overlay = undefined;
      target.append(host);
      expect(host.activations).to.equal(2);
      await host.updateComplete;
      expect([focusedId(host), presented(host), pageOverflow()]).to.deep.equal(['first', true, 'hidden']);
    } finally {
      host.overlay?.deactivate();
      target.remove();
    }
  });

  it('does nothing while closed or before the first update', async () => {
    const closed = await fixture<ModalHost>(fixtureHtml`<h3c-modal-host></h3c-modal-host>`);
    const target = document.createElement('div');
    document.body.append(target);
    try {
      target.append(closed);
      await closed.updateComplete;
      expect([closed.activations, presented(closed)]).to.deep.equal([0, false]);
      const fresh = document.createElement('h3c-modal-host') as ModalHost;
      fresh.open = true;
      target.append(fresh);
      expect(fresh.activations, 'the first update owns activation').to.equal(0);
      await fresh.updateComplete;
      expect([fresh.activations, presented(fresh)]).to.deep.equal([1, true]);
      fresh.open = false;
      await fresh.updateComplete;
    } finally {
      target.remove();
    }
  });

  it('skips the deferred presentation when the host closes or leaves before the update', async () => {
    const host = await fixture<ModalHost>(fixtureHtml`<h3c-modal-host open></h3c-modal-host>`);
    await host.updateComplete;
    const target = document.createElement('div');
    document.body.append(target);
    try {
      target.append(host);
      host.remove();
      await host.updateComplete;
      expect(presented(host), 'detached').to.equal(false);
      target.append(host);
      host.open = false;
      await host.updateComplete;
      expect(presented(host), 'closed').to.equal(false);
    } finally {
      target.remove();
    }
  });

  it('runs only the latest deferred presentation, also after a rejected update', async () => {
    for (const settle of [() => Promise.resolve(true), () => Promise.reject(new Error('update failed'))]) {
      const updateComplete = settle();
      const host = Object.assign(document.createElement('div'), { hasUpdated: true, updateComplete, requestUpdate: () => undefined });
      document.body.append(host);
      const controller = new ModalSurfaceController(host, new NativeModalCarrier(host, {
        onCancel: () => undefined, onUnexpectedClose: () => undefined,
      }));
      const calls: string[] = [];
      const overlay = (label: string) => ({
        focusInitial: () => { calls.push(label); },
        isActive: () => true,
        resume: () => { calls.push(`resume ${label}`); },
      });
      try {
        controller.reconnect({ isOpen: () => true, overlay: () => overlay('a'), activate: () => undefined });
        controller.reconnect({ isOpen: () => true, overlay: () => overlay('b'), activate: () => undefined });
        await updateComplete.catch(() => undefined);
        await Promise.resolve();
        expect(calls).to.deep.equal(['resume a', 'a', 'resume b', 'b', 'b']);
      } finally {
        controller.disconnect();
        host.remove();
      }
    }
  });
});

it('restores the host popover declaration when modal presentation closes', async () => {
  for (const baseline of [null, 'auto']) {
    const host = await fixture<ModalHost>(baseline === null
      ? fixtureHtml`<h3c-modal-host open></h3c-modal-host>`
      : fixtureHtml`<h3c-modal-host open popover="auto" style="display:block"></h3c-modal-host>`);
    await host.updateComplete;
    expect(presented(host), baseline ?? 'no initial popover').to.equal(true);
    expect(host.getAttribute('popover')).to.equal('manual');
    host.open = false;
    await host.updateComplete;
    expect(presented(host)).to.equal(false);
    expect(host.getAttribute('popover')).to.equal(baseline);
  }
});

class AutofocusVetoHost extends ModalHost {
  override activate(): void {
    this.activations += 1;
    this.overlay = activateOverlay({
      host: this,
      panel: () => this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
      onEscape: () => { this.open = false; },
      beforeInitialFocus: () => false,
      suspendWhenUnrendered: true,
    });
  }

  protected override updated(): void {
    if (this.open) this.surface.show();
  }

  protected override render() {
    return this.open ? html`<div part="panel"><slot></slot></div>` : html``;
  }
}
customElements.define('h3c-autofocus-veto-host', AutofocusVetoHost);

describe('ModalSurfaceController host presentation', () => {
  it('promotes the host without letting the popover focusing steps take an autofocus target', async () => {
    const host = await fixture<AutofocusVetoHost>(fixtureHtml`<h3c-autofocus-veto-host><button>Auto</button></h3c-autofocus-veto-host>`);
    const button = host.querySelector('button')!;
    // Set after insertion so document autofocus processing never considers it.
    button.autofocus = true;
    try {
      host.open = true;
      await host.updateComplete;
      await waitUntil(() => presented(host), 'the host is promoted once its panel renders');
      expect(document.activeElement === button, 'focus is left to the owner').to.equal(false);
      expect(host.style.getPropertyValue('visibility')).to.equal('');
    } finally {
      host.open = false;
      await host.updateComplete;
    }
  });

  it('preserves the captured opener when reopened while already active', async () => {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.textContent = 'Trigger';
    document.body.append(opener);
    const host = await fixture<ModalHost>(fixtureHtml`<h3c-modal-host></h3c-modal-host>`);
    try {
      opener.focus();
      host.open = true;
      await host.updateComplete;
      expect(focusedId(host)).to.equal('first');
      opener.style.visibility = 'hidden';

      host.surface.open(() => {
        host.overlay?.resume();
      });

      host.open = false;
      requestAnimationFrame(() => {
        opener.style.visibility = '';
      });
      await host.updateComplete;
      await waitUntil(
        () => opener.style.visibility === '' && document.activeElement === opener,
        'deferred focus return did not restore focus to the preserved opener',
      );
    } finally {
      host.open = false;
      await host.updateComplete;
      opener.remove();
    }
  });
});

describe('ModalSurfaceController.show', () => {
  for (const [name, content, expected] of [
    ['leaves the host visible when nothing in it asks for autofocus', '', ''],
    ['hides the host while it is presented when its content asks for autofocus', '<button autofocus>Apply</button>', 'hidden'],
  ] as const) {
    it(name, async function () {
      const host = await fixture<ModalHost>(fixtureHtml`<h3c-modal-host></h3c-modal-host>`);
      if (typeof host.showPopover !== 'function') this.skip();
      host.innerHTML = content;
      const during: string[] = [];
      const showPopover = host.showPopover.bind(host);
      host.showPopover = () => { during.push(host.style.visibility); showPopover(); };
      host.open = true;
      await host.updateComplete;
      expect(during).to.deep.equal([expected]);
      expect([presented(host), focusedId(host), host.style.visibility]).to.deep.equal([true, 'first', '']);
      host.open = false;
      await host.updateComplete;
    });
  }

  it('gives an authored visibility back, and leaves a popover mode the author changed meanwhile', async function () {
    const host = await fixture<ModalHost>(fixtureHtml`<h3c-modal-host style="visibility: inherit !important"><button autofocus>Apply</button></h3c-modal-host>`);
    if (typeof host.showPopover !== 'function') this.skip();
    host.open = true;
    await host.updateComplete;
    expect([presented(host), host.style.getPropertyValue('visibility'), host.style.getPropertyPriority('visibility')])
      .to.deep.equal([true, 'inherit', 'important']);
    host.setAttribute('popover', 'auto');
    host.open = false;
    await host.updateComplete;
    await waitUntil(() => !presented(host));
    expect(host.getAttribute('popover')).to.equal('auto');
  });
});
