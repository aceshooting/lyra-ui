import { expect, fixture, html } from '@open-wc/testing';
import { LyraElement } from '../../internal/lyra-element.js';
import { renderViewerLoading, viewerLoadingStyles } from './viewer-loading.js';
import { setForcedColors, setReducedMotion } from '../../../test/wtr-media.js';
import '../lr-archive-viewer.js';
import '../lr-calendar-viewer.js';
import '../lr-contact-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-email-viewer.js';
import '../lr-html-viewer.js';
import '../lr-notebook-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-xml-viewer.js';

class ViewerLoadingFixture extends LyraElement {
  static override styles = [LyraElement.styles, viewerLoadingStyles];
  protected override render() { return renderViewerLoading('Loading document…'); }
}

if (!customElements.get('test-viewer-loading')) {
  customElements.define('test-viewer-loading', ViewerLoadingFixture);
}

describe('shared viewer loading treatment', () => {
  it('covers every viewer-local formerly blank loading container with one busy owner and visible text', async () => {
    const cases = [
      ['lr-archive-viewer', 'fetchState'],
      ['lr-calendar-viewer', 'fetchState'],
      ['lr-contact-viewer', 'fetchState'],
      ['lr-csv-viewer', 'fetchState'],
      ['lr-dataset-viewer', 'fetchState'],
      ['lr-docx-viewer', 'fetchState'],
      ['lr-email-viewer', 'fetchState'],
      ['lr-html-viewer', 'fetchState'],
      ['lr-notebook-viewer', 'loadState'],
      ['lr-spreadsheet-viewer', 'fetchState'],
      ['lr-svg-viewer', 'fetchState'],
      ['lr-xml-viewer', 'xmlState'],
    ] as const;
    const holder = await fixture<HTMLElement>(html`<div style="inline-size: 10rem"></div>`);

    for (const [tagName, stateKey] of cases) {
      const viewer = document.createElement(tagName) as HTMLElement & {
        requestUpdate(): void;
        updateComplete: Promise<unknown>;
      };
      holder.replaceChildren(viewer);
      await viewer.updateComplete;
      (viewer as unknown as Record<string, unknown>)[stateKey] = { kind: 'loading' };
      viewer.requestUpdate();
      await viewer.updateComplete;

      const base = viewer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const label = viewer.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-label')!;
      const indicator = viewer.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-indicator')!;
      expect(base.getAttribute('aria-busy'), tagName).to.equal('true');
      expect(label.textContent, tagName).to.equal('Loading document…');
      expect(label.getBoundingClientRect().height, tagName).to.be.greaterThan(0);
      expect(indicator.getBoundingClientRect().width, tagName).to.be.greaterThan(0);
      expect(viewer.shadowRoot!.querySelectorAll('[role="status"], [role="alert"], [aria-live]'), tagName)
        .to.have.lengthOf(0);

      (viewer as unknown as Record<string, unknown>)[stateKey] = { kind: 'idle' };
      viewer.requestUpdate();
      await viewer.updateComplete;
      expect(base.getAttribute('aria-busy'), tagName).to.equal('false');
      expect(viewer.shadowRoot!.querySelector('.viewer-loading-label') === null, tagName).to.equal(true);
    }
  });

  it('paints a constrained tokenized indicator and ordinary text without creating another live region', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 10rem"><test-viewer-loading></test-viewer-loading></div>
    `);
    const host = wrapper.querySelector('test-viewer-loading') as ViewerLoadingFixture;
    await host.updateComplete;
    const spinner = host.shadowRoot!.querySelector<HTMLElement>('[part="spinner"]')!;
    const indicator = host.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-indicator')!;
    const label = host.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-label')!;
    expect(spinner.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
    expect(indicator.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(indicator.getBoundingClientRect().height).to.be.greaterThan(0);
    expect(getComputedStyle(label).display).to.not.equal('none');
    expect(label.textContent).to.equal('Loading document…');
    expect(label.classList.contains('sr-only')).to.be.false;
    expect(host.shadowRoot!.querySelectorAll('[role="status"], [role="alert"], [aria-live]')).to.have.lengthOf(0);
  });

  it('uses the ambient duration for DOCX, email, and HTML loading indicators, inherits it, and stops them under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const cases = [
        ['lr-docx-viewer', 'fetchState'],
        ['lr-email-viewer', 'fetchState'],
        ['lr-html-viewer', 'fetchState'],
      ] as const;
      const holder = await fixture<HTMLElement>(html`
        <div data-lr-theme-scope style="--lr-theme-duration-slow: 3s"></div>
      `);
      const indicators: HTMLElement[] = [];

      for (const [tagName, stateKey] of cases) {
        const viewer = document.createElement(tagName) as HTMLElement & {
          requestUpdate(): void;
          updateComplete: Promise<unknown>;
        };
        holder.append(viewer);
        await viewer.updateComplete;
        (viewer as unknown as Record<string, unknown>)[stateKey] = { kind: 'loading' };
        viewer.requestUpdate();
        await viewer.updateComplete;
        const indicator = viewer.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-indicator')!;
        expect(getComputedStyle(indicator).animationDuration, tagName).to.equal('3s');
        indicators.push(indicator);
      }

      await setReducedMotion('reduce');
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      for (const indicator of indicators) {
        expect(getComputedStyle(indicator).animationName).to.equal('none');
      }
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('stops the indicator under the shared reduced-motion preference attribute', async () => {
    await setReducedMotion('no-preference');
    const el = await fixture<HTMLElement>(html`<test-viewer-loading style="--_lr-motion-animation: none; --_lr-motion-duration: 0.001ms"></test-viewer-loading>`);
    const indicator = el.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-indicator')!;
    expect(getComputedStyle(indicator).animationName).to.equal('none');
  });

  it('keeps the moving segment distinct from the track under forced colors', async () => {
    const el = await fixture<HTMLElement>(html`<test-viewer-loading></test-viewer-loading>`);
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const indicator = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-indicator')!);
      if (CSS.supports('forced-color-adjust', 'none')) expect(indicator.forcedColorAdjust).to.equal('none');
      expect(indicator.borderTopColor).not.to.equal(indicator.borderRightColor);
    } finally {
      await setForcedColors('none');
    }
  });
});
