import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { css } from 'lit';
import { LyraElement } from './lyra-element.js';
import { GlassScrollLayer } from './glass-scroll-layer.js';
import { applyLyraStyleScope } from '../theme/theme.js';
import '../components/lr-app-rail.js';

class LazyGlassFixture extends LyraElement {
  static override properties = { visible: { type: Boolean } };
  visible = false;
  updates = 0;
  readonly material = new GlassScrollLayer(this, '.surface', () => this.visible);
  static override styles = [LyraElement.styles, css`
    :host { display: block; }
    .surface { height: 100px; width: 160px; overflow: auto; }
  `];
  protected override updated(): void { this.updates++; }
  override render() {
    return html`<div class="surface" ?hidden=${!this.visible}><span class="glass-scroll-layer"></span></div>`;
  }
}
customElements.define('test-lazy-glass-layer', LazyGlassFixture);

describe('lazy glass scroll measurements', () => {
  it('does not round a fractional viewport up for the decorative layer', async () => {
    const host = await fixture<LazyGlassFixture>(html`<test-lazy-glass-layer visible></test-lazy-glass-layer>`);
    const surface = host.shadowRoot!.querySelector<HTMLElement>('.surface')!;
    const layer = surface.querySelector<HTMLElement>('.glass-scroll-layer')!;
    surface.style.width = '160.75px';
    surface.style.height = '100.75px';
    host.material.hostUpdated();
    await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-height') === '100.75px');
    expect(layer.style.getPropertyValue('--_lr-glass-viewport-width')).to.equal('160.75px');
  });

  it('measures once per mount and again after a resize or a padding change', async () => {
    const original = window.getComputedStyle;
    let reads = 0;
    window.getComputedStyle = function (this: Window, element: Element, pseudo?: string | null) {
      if (element.className === 'surface') reads++;
      return original.call(window, element, pseudo);
    } as typeof window.getComputedStyle;
    try {
      const host = await fixture<LazyGlassFixture>(html`<test-lazy-glass-layer visible></test-lazy-glass-layer>`);
      const surface = host.shadowRoot!.querySelector<HTMLElement>('.surface')!;
      const layer = surface.querySelector<HTMLElement>('.glass-scroll-layer')!;
      await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-height') === '100px');
      for (let i = 0; i < 4; i++) await nextFrame();
      expect(reads).to.equal(1);
      surface.style.width = '180px';
      await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-width') === '180px');
      surface.style.boxSizing = 'border-box';
      surface.style.paddingTop = '7px';
      await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-padding-top') === '7px');
    } finally { window.getComputedStyle = original; }
  });

  it('does not allocate observers while closed and releases observation on hide', async () => {
    const original = window.ResizeObserver;
    let created = 0;
    let disconnected = 0;
    class TrackedObserver extends original {
      constructor(callback: ResizeObserverCallback) { super(callback); created++; }
      override disconnect(): void { super.disconnect(); disconnected++; }
    }
    window.ResizeObserver = TrackedObserver;
    try {
      const host = await fixture<LazyGlassFixture>(html`<test-lazy-glass-layer></test-lazy-glass-layer>`);
      const layer = host.shadowRoot!.querySelector<HTMLElement>('.glass-scroll-layer')!;
      expect(created).to.equal(0);
      expect(layer.style.getPropertyValue('--_lr-glass-viewport-height')).to.equal('');
      host.visible = true;
      await host.updateComplete;
      await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-height') === '100px');
      expect(created).to.equal(1);
      host.visible = false;
      await host.updateComplete;
      expect(disconnected).to.equal(1);
      host.visible = true;
      await host.updateComplete;
      await waitUntil(() => created === 2);
      host.remove();
    } finally { window.ResizeObserver = original; }
  });

  it('measures the current replacement surface when queued without ResizeObserver', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'ResizeObserver')!;
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined });
    try {
      const host = await fixture<LazyGlassFixture>(html`<test-lazy-glass-layer visible></test-lazy-glass-layer>`);
      const original = host.shadowRoot!.querySelector<HTMLElement>('.surface')!;
      host.material.hostUpdated();
      const replacement = document.createElement('div');
      replacement.className = 'surface';
      replacement.style.height = '180px';
      replacement.innerHTML = '<span class="glass-scroll-layer"></span>';
      original.replaceWith(replacement);
      host.material.hostUpdated();
      host.material.hostUpdated();
      await nextFrame();
      const layer = replacement.querySelector<HTMLElement>('.glass-scroll-layer')!;
      expect(layer.style.getPropertyValue('--_lr-glass-viewport-height')).to.equal('180px');
      const updates = host.updates;
      const parent = host.parentElement!;
      host.remove();
      layer.style.removeProperty('--_lr-glass-viewport-height');
      parent.append(host);
      await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-height') === '180px');
      expect(host.updates).to.equal(updates);
    } finally { Object.defineProperty(window, 'ResizeObserver', descriptor); }
  });

  it('observes live resizes after replacing an already measured surface', async () => {
    const host = await fixture<LazyGlassFixture>(html`<test-lazy-glass-layer visible></test-lazy-glass-layer>`);
    const original = host.shadowRoot!.querySelector<HTMLElement>('.surface')!;
    const originalLayer = original.querySelector<HTMLElement>('.glass-scroll-layer')!;
    await waitUntil(() => originalLayer.style.getPropertyValue('--_lr-glass-viewport-width') === '160px');
    const replacement = document.createElement('div');
    replacement.className = 'surface';
    replacement.innerHTML = '<span class="glass-scroll-layer"></span>';
    original.replaceWith(replacement);
    host.material.hostUpdated();
    const layer = replacement.querySelector<HTMLElement>('.glass-scroll-layer')!;
    await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-width') === '160px');
    replacement.style.width = '220px';
    await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-width') === '220px');
    expect(originalLayer.style.getPropertyValue('--_lr-glass-viewport-width')).to.equal('160px');
  });

  it('skips layout-box writes and ResizeObserver allocation when surface glass is disabled', async () => {
    const original = window.ResizeObserver;
    let created = 0;
    window.ResizeObserver = class extends original {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        created += 1;
      }
    };
    try {
      const host = await fixture<LazyGlassFixture>(
        html`<test-lazy-glass-layer style="--_lr-surface-enabled: 0" visible></test-lazy-glass-layer>`,
      );
      await nextFrame();
      const layer = host.shadowRoot!.querySelector<HTMLElement>('.glass-scroll-layer')!;
      expect(created, 'solid surface allocates no ResizeObserver').to.equal(0);
      expect(layer.style.getPropertyValue('--_lr-glass-viewport-width')).to.equal('');
    } finally {
      window.ResizeObserver = original;
    }
  });

  it('measures once a solid surface becomes glass or a surface that was not displayed appears', async () => {
    const host = await fixture<LazyGlassFixture>(
      html`<test-lazy-glass-layer style="--_lr-surface-enabled: 0" visible></test-lazy-glass-layer>`,
    );
    const surface = host.shadowRoot!.querySelector<HTMLElement>('.surface')!;
    const width = (): string =>
      surface.querySelector<HTMLElement>('.glass-scroll-layer')!.style.getPropertyValue('--_lr-glass-viewport-width');
    await nextFrame();
    await nextFrame();
    expect(width()).to.equal('');
    host.style.removeProperty('--_lr-surface-enabled');
    window.dispatchEvent(new CustomEvent('lr-style-change'));
    await waitUntil(() => width() === '160px', 'the switch to glass is measured');

    const second = await fixture<LazyGlassFixture>(html`<test-lazy-glass-layer></test-lazy-glass-layer>`);
    const late = second.shadowRoot!.querySelector<HTMLElement>('.surface')!;
    late.style.display = 'none';
    second.visible = true;
    await second.updateComplete;
    await nextFrame();
    await nextFrame();
    late.style.removeProperty('display');
    const layer = late.querySelector<HTMLElement>('.glass-scroll-layer')!;
    await waitUntil(() => layer.style.getPropertyValue('--_lr-glass-viewport-width') === '160px', 'the display is measured');
  });

  it('measures a solid surface once a style scope around it, also outside its shadow root, turns to glass', async () => {
    const scope = await fixture<HTMLElement>(html`<div><div></div><lr-app-rail></lr-app-rail></div>`);
    scope.firstElementChild!.attachShadow({ mode: 'open' }).innerHTML = '<lr-app-rail></lr-app-rail>';
    const rails = [scope.querySelector('lr-app-rail')!, scope.firstElementChild!.shadowRoot!.querySelector('lr-app-rail')!];
    await Promise.all(rails.map((rail) => rail.updateComplete));
    applyLyraStyleScope(scope, { surface: 'solid' });
    for (let i = 0; i < 3; i++) await nextFrame();
    const widths = (): string[] => rails.map((rail) =>
      rail.shadowRoot!.querySelector<HTMLElement>('.glass-scroll-layer')!.style.getPropertyValue('--_lr-glass-viewport-width'));
    expect(widths()).to.deep.equal(['', '']);
    applyLyraStyleScope(scope, { surface: 'glass' });
    await waitUntil(() => widths().every((width) => parseFloat(width) > 0), 'both rails are measured');
  });

  it('measures a solid surface once the wrapper of its slot turns to glass', async () => {
    const page = await fixture<HTMLElement>(html`<div><lr-app-rail></lr-app-rail></div>`);
    const root = page.attachShadow({ mode: 'open' });
    root.innerHTML = '<div><slot></slot></div>';
    const wrapper = root.querySelector<HTMLElement>('div')!;
    applyLyraStyleScope(wrapper, { surface: 'solid' });
    const rail = page.querySelector('lr-app-rail')!;
    await rail.updateComplete;
    for (let i = 0; i < 3; i++) await nextFrame();
    const width = (): string =>
      rail.shadowRoot!.querySelector<HTMLElement>('.glass-scroll-layer')!.style.getPropertyValue('--_lr-glass-viewport-width');
    expect(width()).to.equal('');
    applyLyraStyleScope(wrapper, { surface: 'glass' });
    await waitUntil(() => parseFloat(width()) > 0, 'the rail is measured');
  });

  it('coalesces repeated hostUpdated() measurements into one layout pass', async () => {
    const host = await fixture<LazyGlassFixture>(html`<test-lazy-glass-layer visible></test-lazy-glass-layer>`);
    for (let i = 0; i < 2; i++) await nextFrame();
    const surface = host.shadowRoot!.querySelector<HTMLElement>('.surface')!;
    let layoutReads = 0;
    const origClientWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
    Object.defineProperty(surface, 'clientWidth', {
      configurable: true,
      get: () => {
        layoutReads += 1;
        return origClientWidth.call(surface);
      },
    });
    try {
      host.material.hostUpdated();
      host.material.hostUpdated();
      host.material.hostUpdated();
      expect(layoutReads, 'synchronous hostUpdated() does not read layout inline').to.equal(0);
      await nextFrame();
      expect(layoutReads, 'the shared layout pass measures once').to.equal(1);
    } finally {
      delete (surface as { clientWidth?: unknown }).clientWidth;
    }
  });
});
