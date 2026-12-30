import { withClipboard } from '../../../../test/clipboard.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { captureDeprecationWarnings, expectDeprecatedUsage } from '../../../../test/expected-deprecations.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { registerLyraLocale } from '../../../localization.js';
import { registerDiagramRenderer, unregisterDiagramRenderer } from './diagram-renderer.js';
import type { LyraDiagramViewer } from './diagram-viewer.class.js';
import '../../lr-diagram-viewer.js';

// `showToolbar` is the deprecated inverse of `withoutToolbar`.
expectDeprecatedUsage('lr-diagram-viewer', 'property', 'showToolbar');

const FLOW_CODE = `flowchart TD
  Start[Start] --> Check{Valid?}
  Check -->|Yes| Ship(Ship It)
  Check -->|No| Fix[Fix Bug]`;

async function waitLoaded(el: LyraDiagramViewer): Promise<void> {
  await waitUntil(() => el.getSanitizedSvg() !== null, 'diagram should render sanitized SVG');
  await el.updateComplete;
}

describe('<lr-diagram-viewer> interactions, a11y, theming & RTL', () => {
  afterEach(() => {
    unregisterDiagramRenderer('mermaid');
    unregisterDiagramRenderer('flowchart');
    unregisterDiagramRenderer('sequence');
  });

  it('controls zoom via toolbar buttons, methods, keyboard, wheel, clamping, and blank attributes', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    const zoomInBtn = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in"]')!;
    const zoomOutBtn = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-out"]')!;
    const resetBtn = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-reset"]')!;
    const viewport = () => el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;

    expect(resetBtn().textContent?.trim()).to.include('100%');

    // Click zoom in -> 1.25
    let zoomPromise = oneEvent(el, 'lr-zoom-change');
    zoomInBtn().click();
    let zoomEv = (await zoomPromise) as CustomEvent<{ readonly zoom: number }>;
    await el.updateComplete;
    expect(zoomEv.detail.zoom).to.equal(1.25);
    expect(Object.isFrozen(zoomEv.detail)).to.equal(true);
    expect(resetBtn().textContent?.trim()).to.include('125%');

    // Click zoom out -> 1
    zoomPromise = oneEvent(el, 'lr-zoom-change');
    zoomOutBtn().click();
    zoomEv = (await zoomPromise) as CustomEvent<{ readonly zoom: number }>;
    await el.updateComplete;
    expect(zoomEv.detail.zoom).to.equal(1);

    // Clamp extremes & non-finite values + blank zoom attribute
    el.zoom = 99;
    await el.updateComplete;
    expect(el.zoom).to.equal(4);
    expect(zoomInBtn().disabled).to.equal(true);
    // Calling zoomIn at max is a no-op
    el.zoomIn();
    expect(el.zoom).to.equal(4);

    el.zoom = 0.01;
    await el.updateComplete;
    expect(el.zoom).to.equal(0.25);
    expect(zoomOutBtn().disabled).to.equal(true);

    el.zoom = Number.NaN;
    await el.updateComplete;
    expect(el.zoom).to.equal(1);

    el.setAttribute('zoom', '   ');
    await el.updateComplete;
    expect(el.zoom).to.equal(1);

    // Viewport keyboard shortcuts: '+', '-', '0'
    zoomPromise = oneEvent(el, 'lr-zoom-change');
    viewport().dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    zoomEv = (await zoomPromise) as CustomEvent<{ readonly zoom: number }>;
    expect(zoomEv.detail.zoom).to.equal(1.25);

    zoomPromise = oneEvent(el, 'lr-zoom-change');
    viewport().dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true }));
    zoomEv = (await zoomPromise) as CustomEvent<{ readonly zoom: number }>;
    expect(zoomEv.detail.zoom).to.equal(1);

    el.zoom = 2;
    await el.updateComplete;
    zoomPromise = oneEvent(el, 'lr-zoom-change');
    viewport().dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
    zoomEv = (await zoomPromise) as CustomEvent<{ readonly zoom: number }>;
    expect(zoomEv.detail.zoom).to.equal(1);

    // Ignored keyboard event (ctrlKey modifier and non-shortcut key) do not change zoom
    viewport().dispatchEvent(new KeyboardEvent('keydown', { key: '+', ctrlKey: true, bubbles: true }));
    viewport().dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(el.zoom).to.equal(1);

    // Ctrl+wheel zooms; horizontal zero-delta and plain wheel do not zoom
    viewport().dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
    expect(el.zoom).to.equal(1);

    viewport().dispatchEvent(new WheelEvent('wheel', { deltaY: 0, ctrlKey: true, bubbles: true, cancelable: true }));
    expect(el.zoom).to.equal(1);

    zoomPromise = oneEvent(el, 'lr-zoom-change');
    viewport().dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }));
    zoomEv = (await zoomPromise) as CustomEvent<{ readonly zoom: number }>;
    expect(zoomEv.detail.zoom).to.be.greaterThan(1);

    // Reset button returns zoom to 1
    zoomPromise = oneEvent(el, 'lr-zoom-change');
    resetBtn().click();
    zoomEv = (await zoomPromise) as CustomEvent<{ readonly zoom: number }>;
    expect(zoomEv.detail.zoom).to.equal(1);
  });

  it('pans an overflowing diagram stage via pointer drag and ends cleanly on pointercancel', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer
        style="inline-size: 240px; --lr-diagram-viewer-max-height: 140px;"
        .zoom=${2.5}
        .code=${FLOW_CODE}
      ></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    const stage = el.shadowRoot!.querySelector<HTMLElement>('.viewport-stage')!;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    expect(stage.hasAttribute('data-pannable')).to.equal(true);

    // Mock pointer capture so synthetic PointerEvents in headless engines exercise the full drag path
    let captured = false;
    stage.setPointerCapture = () => { captured = true; };
    stage.hasPointerCapture = () => captured;
    stage.releasePointerCapture = () => { captured = false; };

    stage.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 120,
      clientY: 100,
      bubbles: true,
    }));
    expect(stage.hasAttribute('data-panning')).to.equal(true);

    stage.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 80,
      clientY: 60,
      bubbles: true,
    }));
    expect(viewport.scrollLeft >= 0).to.equal(true);

    stage.dispatchEvent(new PointerEvent('pointercancel', {
      pointerId: 1,
      pointerType: 'mouse',
      bubbles: true,
    }));
    expect(stage.hasAttribute('data-panning')).to.equal(false);

    // Non-mouse pointerdown is ignored
    stage.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 2,
      pointerType: 'touch',
      button: 0,
      clientX: 50,
      clientY: 50,
      bubbles: true,
    }));
    expect(stage.hasAttribute('data-panning')).to.equal(false);

    // Failed pointer capture and mismatched pointerId move/end are safe no-ops
    stage.setPointerCapture = () => { throw new DOMException('NotFound', 'NotFoundError'); };
    stage.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 3,
      pointerType: 'mouse',
      button: 0,
      clientX: 50,
      clientY: 50,
      bubbles: true,
    }));
    expect(stage.hasAttribute('data-panning')).to.equal(false);
    stage.dispatchEvent(new PointerEvent('pointermove', { pointerId: 99, clientX: 10, clientY: 10, bubbles: true }));
    stage.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99, bubbles: true }));

    // Non-overflowing viewport ignores pointerdown
    const smallEl = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer style="inline-size: 900px;" .code=${'flowchart TD\n  A[Hi] --> B[Ok]'}></lr-diagram-viewer>
    `);
    await waitLoaded(smallEl);
    const smallStage = smallEl.shadowRoot!.querySelector<HTMLElement>('.viewport-stage')!;
    smallStage.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 4,
      pointerType: 'mouse',
      button: 0,
      clientX: 20,
      clientY: 20,
      bubbles: true,
    }));
    expect(smallStage.hasAttribute('data-panning')).to.equal(false);
  });

  it('ends a pan when the diagram is replaced, hidden or zoomed, and pans again afterwards', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer
        style="inline-size: 240px; --lr-diagram-viewer-max-height: 140px;"
        .zoom=${2.5}
        .code=${FLOW_CODE}
      ></lr-diagram-viewer>
    `);
    const part = (selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector)!;
    const send = (type: string, client: number, buttons = 1) => part('.viewport-stage').dispatchEvent(new PointerEvent(type, {
      pointerId: 1, pointerType: 'mouse', button: 0, buttons, clientX: client, clientY: client, bubbles: true,
    }));
    const changes: [string, () => void, () => void][] = [
      ['source view', () => { el.withSource = true; }, () => { el.withSource = false; }],
      ['new code', () => { el.code = `${FLOW_CODE}\n  Fix --> Start`; }, () => {}],
      ['zoom', () => { el.zoom = 3; }, () => {}],
      ['reset', () => el.resetZoom(), () => { el.zoom = 2.5; }],
    ];
    for (const [name, change, undo] of changes) {
      await waitLoaded(el);
      const stage = part('.viewport-stage');
      stage.setPointerCapture = () => {};
      stage.hasPointerCapture = () => true;
      stage.releasePointerCapture = () => {};
      part('[part="viewport"]').scrollTo({ left: 0, top: 0, behavior: 'instant' });
      send('pointerdown', 100);
      send('pointermove', 80);
      expect(part('[part="viewport"]').scrollTop, name).to.equal(20);
      el.label = `Diagram ${name}`;
      await el.updateComplete;
      expect(stage.hasAttribute('data-panning'), name).to.equal(true);
      change();
      await waitUntil(() => !stage.isConnected || !stage.hasAttribute('data-panning'), name);
      undo();
      await waitLoaded(el);
      await waitUntil(() => part('.viewport-stage') !== null, name);
      const { scrollTop } = part('[part="viewport"]');
      send('pointermove', 40, 0);
      send('pointerup', 40, 0);
      if (name !== 'reset') expect(part('[part="viewport"]').scrollTop, name).to.equal(scrollTop);
    }
  });

  it('toggles between SVG and raw source cleanly and respects show-toolbar="false"', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-toggle"]')!;
    // The label names the view that the button shows next, so it has no pressed state beside it.
    expect(toggle.hasAttribute('aria-pressed')).to.equal(false);
    expect(toggle.textContent?.trim()).to.equal('Source');

    toggle.click();
    await el.updateComplete;
    expect(el.withSource).to.equal(true);
    expect(toggle.hasAttribute('aria-pressed')).to.equal(false);
    expect(toggle.textContent?.trim()).to.equal('Diagram');
    expect(el.shadowRoot!.querySelector('[part="source"]')?.textContent).to.equal(FLOW_CODE);
    expect(el.shadowRoot!.querySelector('[part="svg"]') === null).to.equal(true);
    await expect(el).to.be.accessible();

    // Toggling back restores the sanitized SVG
    toggle.click();
    await el.updateComplete;
    expect(el.withSource).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="svg"] svg') !== null).to.equal(true);

    // Hide toolbar
    el.showToolbar = false;
    await el.updateComplete;
    expect(el.getAttribute('show-toolbar')).to.equal('false');
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null).to.equal(true);
  });

  it('hides the toolbar with without-toolbar, and shares its state with show-toolbar', async () => {
    const toolbarOf = (target: LyraDiagramViewer) => target.shadowRoot!.querySelector('[part="toolbar"]');
    const plain = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>`);
    expect([plain.withoutToolbar, plain.showToolbar]).to.deep.equal([false, true]);

    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer .code=${FLOW_CODE} without-toolbar></lr-diagram-viewer>`);
    await waitLoaded(el);
    expect(toolbarOf(el) === null).to.equal(true);
    expect(el.showToolbar).to.equal(false);
    expect(el.hasAttribute('show-toolbar'), 'the deprecated attribute stays out of new markup').to.equal(false);

    el.showToolbar = true;
    await el.updateComplete;
    expect(el.withoutToolbar).to.equal(false);
    expect(el.hasAttribute('without-toolbar')).to.equal(false);
    expect(toolbarOf(el) !== null).to.equal(true);

    el.withoutToolbar = true;
    await el.updateComplete;
    expect(el.hasAttribute('without-toolbar')).to.equal(true);
    expect(toolbarOf(el) === null).to.equal(true);

    const both = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer .code=${FLOW_CODE} show-toolbar="false" without-toolbar></lr-diagram-viewer>
    `);
    await waitLoaded(both);
    expect(toolbarOf(both) === null).to.equal(true);
    both.removeAttribute('show-toolbar');
    await both.updateComplete;
    expect(both.withoutToolbar, 'the last write wins').to.equal(false);
    expect(toolbarOf(both) !== null).to.equal(true);
  });

  it('warns once for show-toolbar and never for without-toolbar', async () => {
    const usage = [{ tag: 'lr-diagram-viewer', kind: 'property', name: 'showToolbar' }] as const;
    expect(await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer without-toolbar></lr-diagram-viewer>`);
      el.withoutToolbar = false;
      await el.updateComplete;
    })).to.have.length(0);
    expect(await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer show-toolbar="false"></lr-diagram-viewer>`);
      el.showToolbar = true;
      await el.updateComplete;
    })).to.have.length(1);
  });

  it('supports canonical with-source without reflection leak and keeps deprecated show-source working with one warning', async () => {
    const usage = [{ tag: 'lr-diagram-viewer', kind: 'property', name: 'showSource' }] as const;
    const cleanWarnings = await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer .code=${FLOW_CODE} with-source></lr-diagram-viewer>`);
      await waitLoaded(el);
      expect([el.withSource, el.showSource]).to.deep.equal([true, true]);
      expect(el.hasAttribute('with-source')).to.equal(true);
      expect(el.hasAttribute('show-source')).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="source"]') !== null).to.equal(true);
      el.withSource = false;
      await el.updateComplete;
      expect(el.hasAttribute('with-source')).to.equal(false);
      expect(el.hasAttribute('show-source')).to.equal(false);
    });
    expect(cleanWarnings).to.have.length(0);

    const aliasWarnings = await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer .code=${FLOW_CODE} show-source></lr-diagram-viewer>`);
      await waitLoaded(el);
      expect([el.withSource, el.showSource]).to.deep.equal([true, true]);
      expect(el.shadowRoot!.querySelector('[part="source"]') !== null).to.equal(true);
      el.showSource = false;
      await el.updateComplete;
      expect([el.withSource, el.showSource]).to.deep.equal([false, false]);
    });
    expect(aliasWarnings).to.have.length(1);
  });

  it('returns only the outcome of the current copy when a previous write finishes later', async () => {
    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>`);
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    await withClipboard({ writeText: (text: string) => text === FLOW_CODE ? pending : Promise.resolve() }, async () => {
      const first = el.copySource();
      el.code = 'flowchart TD\nA --> B';
      const second = await el.copySource();
      finish();
      expect(await first).to.equal(undefined);
      expect(second).to.deep.equal({ ok: true, text: el.code });
    });
  });

  it('returns the copy outcome even when a listener stops event delivery', async () => {
    const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>`);
    el.addEventListener('lr-copy', event => event.stopImmediatePropagation());
    await withClipboard({ writeText: () => Promise.resolve() }, async () => {
      expect(await el.copySource()).to.deep.equal({ ok: true, text: FLOW_CODE });
    });
  });

  it('copies diagram source and reports both clipboard success and clipboard failure outcomes', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      let copiedText = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            copiedText = text;
          },
        },
      });

      const copyPromise = oneEvent(el, 'lr-copy');
      const copyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      copyBtn.click();
      const copyEv = (await copyPromise) as CustomEvent<{ readonly ok: boolean; readonly text: string }>;
      await el.updateComplete;

      expect(copiedText).to.equal(FLOW_CODE);
      expect(copyEv.detail.ok).to.equal(true);
      expect(copyBtn.textContent?.trim()).to.include('Copied!');

      // Failure path
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async () => {
            throw new DOMException('Denied', 'NotAllowedError');
          },
        },
      });

      const failures: string[] = [];
      for (const name of ['lr-error', 'lr-copy-error']) el.addEventListener(name, () => failures.push(name));
      const outcome = await el.copySource();
      await el.updateComplete;

      expect(failures).to.deep.equal(['lr-copy-error']);
      expect(outcome?.ok).to.equal(false);
      expect(copyBtn.textContent?.trim()).to.include('Copy failed');

      // Empty source returns undefined
      el.code = '';
      await el.updateComplete;
      expect(await el.copySource()).to.equal(undefined);
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        delete (navigator as unknown as Record<string, unknown>)['clipboard'];
      }
    }
  });

  it('navigates toolbar controls with roving tabindex in both LTR and RTL', async () => {
    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>
    `);
    await waitLoaded(el);

    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    const buttons = Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.length).to.equal(5);
    expect(buttons[0]!.getAttribute('tabindex')).to.equal('0');

    buttons[0]!.focus();
    buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === buttons[1]).to.equal(true);

    // Focus zoom-in (2) and source-toggle (3), plus non-navigation key and toolbar-root keydown
    buttons[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === buttons[2]).to.equal(true);

    buttons[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === buttons[3]).to.equal(true);

    buttons[3]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    toolbar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    // Empty viewer toolbar keydown when all buttons are disabled is a safe no-op
    const emptyEl = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
    await emptyEl.updateComplete;
    emptyEl.shadowRoot!
      .querySelector<HTMLElement>('[part="toolbar"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    buttons[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === buttons[4]).to.equal(true);

    buttons[4]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === buttons[0]).to.equal(true);

    buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === buttons[4]).to.equal(true);

    // RTL reverses horizontal arrows AND mirrors flowchart/sequence layouts
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer>
      </div>
    `);
    const rtlEl = rtlWrap.querySelector<LyraDiagramViewer>('lr-diagram-viewer')!;
    await waitLoaded(rtlEl);

    const rtlButtons = Array.from(rtlEl.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="toolbar"] button'));
    rtlButtons[0]!.focus();
    rtlButtons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await rtlEl.updateComplete;
    expect(rtlEl.shadowRoot!.activeElement === rtlButtons[1]).to.equal(true);

    rtlButtons[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await rtlEl.updateComplete;
    expect(rtlEl.shadowRoot!.activeElement === rtlButtons[0]).to.equal(true);

    // RTL sequence diagram renders cleanly
    const rtlSeqLoad = oneEvent(rtlEl, 'lr-load');
    rtlEl.code = 'sequenceDiagram\n  Alice->>Bob: Marhaba';
    await rtlSeqLoad;
    expect(rtlEl.getSanitizedSvg()?.includes('Marhaba')).to.equal(true);
    await expect(rtlEl).to.be.accessible();
  });

  it('syncs dark/light/accent theme tokens live, honors reduced motion, and fits 320px containers', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div class="lr-light" style="max-inline-size: 320px;">
        <lr-diagram-viewer
          aria-label="Architecture host name"
          data-lr-motion="reduce"
          .code=${FLOW_CODE}
        ></lr-diagram-viewer>
      </div>
    `);
    const el = wrapper.querySelector<LyraDiagramViewer>('lr-diagram-viewer')!;
    await waitLoaded(el);

    // Host aria-label wins over internal label without duplicate aria-label on [part="base"]
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.getAttribute('aria-label')).to.equal(null);

    // 320px zero horizontal overflow
    expect(base.getBoundingClientRect().width).to.be.at.most(320.5);

    // Reduced motion disables SVG transform transition
    const svgWrap = el.shadowRoot!.querySelector<HTMLElement>('[part="svg"]')!;
    expect(getComputedStyle(svgWrap).transitionDuration).to.equal('0s');
    el.zoom = 1.5;
    await el.updateComplete;
    el.resetZoom();
    expect(el.zoom).to.equal(1);

    // Live dark theme switch updates rendered SVG colors and remains axe-accessible in dark mode
    const lightSvg = el.getSanitizedSvg() ?? '';
    const darkReload = oneEvent(el, 'lr-load');
    wrapper.classList.remove('lr-light');
    wrapper.classList.add('lr-dark');
    wrapper.setAttribute('data-lr-mode', 'dark');
    await darkReload;
    await el.updateComplete;

    const darkSvg = el.getSanitizedSvg() ?? '';
    expect(darkSvg).to.not.equal(lightSvg);
    await expect(el).to.be.accessible();

    // Theme mutation that does not alter resolved tokens does not fail or clear SVG
    wrapper.setAttribute('data-unrelated', 'noop');
    await el.updateComplete;
    expect(el.getSanitizedSvg()).to.equal(darkSvg);
  });

  it('supports unregistered English fallback, .strings overrides, and registerLyraLocale()', async () => {
    const sharedKeys = [
      'copy',
      'copied',
      'copiedToClipboard',
      'copyFailed',
      'loading',
      'pdfViewerCurrentZoom',
      'resetZoom',
      'scrollerLabel',
      'zoomControls',
      'zoomIn',
      'zoomOut',
      'diagramViewerLabel',
      'diagramViewerEmpty',
      'diagramViewerShowSource',
      'diagramViewerShowDiagram',
      'diagramViewerRenderError',
      'diagramViewerSyntaxError',
      'diagramViewerTooLarge',
      'diagramViewerToolbarLabel',
      'diagramViewerSourceLabel',
    ];
    expectLocaleFallback('x-unregistered-diagram-test', sharedKeys);
    expectLocaleFallback('x-diagram-custom', sharedKeys);

    const el = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer lang="x-unregistered-diagram-test"></lr-diagram-viewer>
    `);
    await el.updateComplete;

    // Unregistered locale falls back to English
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal(
      'No diagram to display.',
    );
    expect(el.shadowRoot!.querySelector('[part="zoom-in"]')?.getAttribute('aria-label')).to.equal('Zoom in');

    // .strings overrides reach the DOM for both shared and component keys
    el.strings = {
      zoomIn: 'Agrandir',
      zoomOut: 'Reduire',
      resetZoom: 'Reinitialiser',
      copy: 'Copier',
      zoomControls: 'Commandes zoom',
      diagramViewerLabel: 'Visionneuse',
      diagramViewerEmpty: 'Aucun schema.',
      diagramViewerToolbarLabel: 'Barre schema',
      diagramViewerShowSource: 'Code source',
      diagramViewerShowDiagram: 'Voir schema',
      diagramViewerSourceLabel: 'Source brute',
      diagramViewerSyntaxError: 'Format invalide.',
    } as Record<string, string>;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Visionneuse');
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('Aucun schema.');
    expect(el.shadowRoot!.querySelector('[part="toolbar"]')?.getAttribute('aria-label')).to.equal('Barre schema');
    expect(el.shadowRoot!.querySelector('[part="zoom-in"]')?.getAttribute('aria-label')).to.equal('Agrandir');
    expect(el.shadowRoot!.querySelector('[part="zoom-out"]')?.getAttribute('aria-label')).to.equal('Reduire');
    expect(el.shadowRoot!.querySelector('[part="source-toggle"]')?.textContent?.trim()).to.equal('Code source');
    expect(el.shadowRoot!.querySelector('[part="copy-button"]')?.textContent?.trim()).to.include('Copier');

    el.withSource = true;
    el.code = FLOW_CODE;
    await waitLoaded(el);
    expect(el.shadowRoot!.querySelector('[part="source-toggle"]')?.textContent?.trim()).to.equal('Voir schema');
    expect(el.shadowRoot!.querySelector('[part="source"]')?.getAttribute('aria-label')).to.equal('Source brute');

    el.withSource = false;
    const errEv = oneEvent(el, 'lr-render-error');
    el.code = 'invalid syntax $$$';
    await errEv;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal('Format invalide.');

    // Registered locale catalog reaches the DOM
    registerLyraLocale('x-diagram-custom', { zoomIn: 'Catalog Zoom In' });
    const localeEl = await fixture<LyraDiagramViewer>(html`
      <lr-diagram-viewer lang="x-diagram-custom" .code=${FLOW_CODE}></lr-diagram-viewer>
    `);
    await waitLoaded(localeEl);
    expect(localeEl.shadowRoot!.querySelector('[part="zoom-in"]')?.getAttribute('aria-label')).to.equal(
      'Catalog Zoom In',
    );
  });

  it('survives same-task DOM moves, full disconnect/reconnect, and iframe adoption', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <div id="slot-a"><lr-diagram-viewer .code=${FLOW_CODE}></lr-diagram-viewer></div>
        <div id="slot-b"></div>
      </div>
    `);
    const el = container.querySelector<LyraDiagramViewer>('lr-diagram-viewer')!;
    const slotB = container.querySelector<HTMLDivElement>('#slot-b')!;
    await waitLoaded(el);
    const beforeSvg = el.getSanitizedSvg();

    // Same-task move preserves state
    slotB.append(el);
    await el.updateComplete;
    expect(el.getSanitizedSvg()).to.equal(beforeSvg);

    // Genuine disconnect resets after microtask, then reconnect re-renders
    el.remove();
    await Promise.resolve();
    expect(el.getSanitizedSvg()).to.equal(null);

    const reload = oneEvent(el, 'lr-load');
    slotB.append(el);
    await reload;
    expect(el.getSanitizedSvg()?.includes('Start')).to.equal(true);

    // Adopt into an iframe document
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameDoc = iframe.contentDocument!;
      const adoptedLoad = oneEvent(el, 'lr-load');
      frameDoc.body.append(el);
      await adoptedLoad;
      expect(el.ownerDocument === frameDoc).to.equal(true);
      expect(el.getSanitizedSvg()?.includes('Start')).to.equal(true);
    } finally {
      iframe.remove();
    }
  });

  it('aligns zoomed SVG bounds with its footprint box without dead margins or overflow in LTR and RTL', async () => {
    registerDiagramRenderer('mermaid', () =>
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect width="400" height="200"/></svg>',
    );
    for (const dir of ['ltr', 'rtl'] as const) {
      const wrap = await fixture<HTMLDivElement>(html`
        <div dir=${dir} style="inline-size: 600px">
          <lr-diagram-viewer data-lr-motion="reduce" format="mermaid" .zoom=${2} .code=${'box'}></lr-diagram-viewer>
        </div>
      `);
      const el = wrap.querySelector<LyraDiagramViewer>('lr-diagram-viewer')!;
      await waitLoaded(el);

      const stage = el.shadowRoot!.querySelector<HTMLElement>('.viewport-stage')!;
      const footprint = el.shadowRoot!.querySelector<HTMLElement>('.svg-footprint')!;
      const svgBox = el.shadowRoot!.querySelector<HTMLElement>('[part="svg"]')!;

      // At zoom=2 (800x400), scaled [part="svg"] must match .svg-footprint and .viewport-stage without shifting or overflowing.
      const stageRect2 = stage.getBoundingClientRect();
      const footRect2 = footprint.getBoundingClientRect();
      const svgRect2 = svgBox.getBoundingClientRect();
      expect(svgRect2.width).to.be.closeTo(800, 2);
      expect(svgRect2.height).to.be.closeTo(400, 2);
      expect(svgRect2.left).to.be.closeTo(footRect2.left, 2);
      expect(svgRect2.right).to.be.closeTo(footRect2.right, 2);
      expect(svgRect2.top).to.be.closeTo(footRect2.top, 2);
      expect(svgRect2.bottom).to.be.closeTo(footRect2.bottom, 2);
      expect(svgRect2.left).to.be.at.least(stageRect2.left - 2);
      expect(svgRect2.right).to.be.at.most(stageRect2.right + 2);

      // At zoom=0.5 (200x100), scaled [part="svg"] must match its footprint and center cleanly in the wider stage.
      el.zoom = 0.5;
      await el.updateComplete;
      const stageRectHalf = stage.getBoundingClientRect();
      const footRectHalf = footprint.getBoundingClientRect();
      const svgRectHalf = svgBox.getBoundingClientRect();
      expect(svgRectHalf.width).to.be.closeTo(200, 2);
      expect(svgRectHalf.height).to.be.closeTo(100, 2);
      expect(svgRectHalf.left).to.be.closeTo(footRectHalf.left, 2);
      expect(svgRectHalf.right).to.be.closeTo(footRectHalf.right, 2);
      expect(svgRectHalf.left - stageRectHalf.left).to.be.closeTo(stageRectHalf.right - svgRectHalf.right, 3);
    }
  });
});
