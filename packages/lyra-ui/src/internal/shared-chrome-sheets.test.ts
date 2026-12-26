import { expect, fixture, html } from '@open-wc/testing';
import { css, LitElement, type CSSResultGroup } from 'lit';
import { setReducedMotion } from '../../test/wtr-media.js';
import {
  chartDataTableBaseStyles,
  chartDataTableToggleStyles,
  chartResetZoomButtonStyles,
} from './chart-data-table-toggle.styles.js';
import {
  emptyStateStyles,
  errorStateStyles,
  limitNoticeStyles,
  stateNoticeStyles,
} from './data-state-renderer.styles.js';
import { disclosurePanelChromeStyles } from './disclosure-panel.styles.js';
import {
  formattedEditorChromeStyles,
  formatToolbarButtonStyles,
} from './format-toolbar.styles.js';
import { hostTokens } from './host-tokens.styles.js';
import { interactiveTransition } from './interactive-control.styles.js';
import { composeStyleGroup } from './layout-fragments.styles.js';
import { listboxUnknownValueStyles } from './listbox-field.styles.js';
import { nativeSelectChevronStyles } from './native-select-chevron.styles.js';
import {
  pickerLoadRetryStyles,
  pickerPopupScrollbarStyles,
  pickerSearchBoxStyles,
  pickerWebkitSearchResetStyles,
} from './picker-chrome.styles.js';
import { retrievalCardChromeStyles } from './retrieval-card.styles.js';

const sharedProbeSheet = css`
  .probe-box {
    padding: 6px;
  }
`;

const composedGroup = composeStyleGroup(
  sharedProbeSheet,
  css`
    .probe-accent {
      display: flex;
    }
  `
);

class TestSharedSheetHostA extends LitElement {
  static override styles: CSSResultGroup = [
    hostTokens,
    composedGroup,
    retrievalCardChromeStyles,
    disclosurePanelChromeStyles,
    chartDataTableBaseStyles,
    chartDataTableToggleStyles,
    chartResetZoomButtonStyles,
    pickerWebkitSearchResetStyles,
    pickerSearchBoxStyles,
    pickerLoadRetryStyles,
    pickerPopupScrollbarStyles,
    listboxUnknownValueStyles,
    formattedEditorChromeStyles,
    formatToolbarButtonStyles,
    nativeSelectChevronStyles,
    stateNoticeStyles,
    css`
      :host {
        --lr-transition-interactive: background-color 150ms ease;
        --_lr-retrieval-card-bg: rgb(12, 34, 56);
        --_lr-panel-bg: rgb(21, 43, 65);
      }
      .moving {
        ${interactiveTransition}
      }
      .plain-transition {
        transition: opacity 150ms ease;
      }
      [part='data-table-toggle'] {
        --_lr-chart-toggle-bg: rgb(44, 55, 66);
      }
    `,
  ];

  override render() {
    return html`
      <div part="base" class="probe-box">
        <button part="header" type="button" class="moving">Header</button>
        <div class="plain-transition">Plain</div>
        <div part="search">
          <input part="search-input" type="search" />
          <button part="search-clear" type="button">x</button>
        </div>
        <button part="load-retry" type="button">Retry</button>
        <button part="data-table-toggle" type="button">Table</button>
        <div>
          <button part="reset-zoom-button" type="button">Reset</button>
        </div>
        <div part="limit">Limit</div>
        <div part="empty">Empty</div>
        <div part="error">Error</div>
        <div data-native-select-wrapper>
          <select aria-label="Choice"><option>One</option></select>
          <span data-native-select-chevron></span>
        </div>
      </div>
    `;
  }
}

class TestSharedSheetHostB extends LitElement {
  static override styles: CSSResultGroup = [
    hostTokens,
    composedGroup,
    chartDataTableToggleStyles,
  ];

  override render() {
    return html`<button part="data-table-toggle" type="button">Toggle B</button>`;
  }
}

customElements.define('lr-test-shared-sheet-a', TestSharedSheetHostA);
customElements.define('lr-test-shared-sheet-b', TestSharedSheetHostB);

describe('shared Constructable Stylesheet chrome singletons', () => {
  it('composeStyleGroup returns a real array with a non-enumerable flattened cssText view', () => {
    expect(Array.isArray(composedGroup)).to.equal(true);
    expect(composedGroup.cssText).to.include('.probe-box');
    expect(composedGroup.cssText).to.include('.probe-accent');
    expect(Object.keys(composedGroup)).to.not.include('cssText');
  });

  it('shares Constructable Stylesheet instances across distinct component shadow roots', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-test-shared-sheet-a></lr-test-shared-sheet-a>
        <lr-test-shared-sheet-b></lr-test-shared-sheet-b>
      </div>
    `);
    const hostA = root.querySelector<TestSharedSheetHostA>('lr-test-shared-sheet-a')!;
    const hostB = root.querySelector<TestSharedSheetHostB>('lr-test-shared-sheet-b')!;
    await Promise.all([hostA.updateComplete, hostB.updateComplete]);

    const sheetsA = hostA.shadowRoot!.adoptedStyleSheets;
    const sheetsB = hostB.shadowRoot!.adoptedStyleSheets;
    expect(sheetsA.length).to.be.greaterThan(1);
    expect(sheetsA).to.include(sharedProbeSheet.styleSheet!);
    expect(sheetsB).to.include(sharedProbeSheet.styleSheet!);
    expect(sheetsA).to.include(chartDataTableToggleStyles.styleSheet!);
    expect(sheetsB).to.include(chartDataTableToggleStyles.styleSheet!);
  });

  it('collapses transitions under both prefers-reduced-motion: reduce and host data-lr-motion="reduce"', async () => {
    const el = await fixture<TestSharedSheetHostA>(
      html`<lr-test-shared-sheet-a></lr-test-shared-sheet-a>`
    );
    await el.updateComplete;
    const moving = el.shadowRoot!.querySelector<HTMLElement>('.moving')!;
    const plain = el.shadowRoot!.querySelector<HTMLElement>('.plain-transition')!;

    expect(getComputedStyle(plain).transitionProperty).to.equal('opacity');

    el.setAttribute('data-lr-motion', 'reduce');
    expect(getComputedStyle(moving).transitionProperty).to.equal('none');
    expect(getComputedStyle(moving).transitionDuration).to.equal('0s');
    expect(getComputedStyle(plain).transitionProperty).to.equal('none');
    expect(getComputedStyle(plain).transitionDuration).to.equal('0s');
    el.removeAttribute('data-lr-motion');

    try {
      await setReducedMotion('reduce');
      expect(getComputedStyle(moving).transitionProperty).to.equal('none');
      expect(getComputedStyle(moving).transitionDuration).to.equal('0s');
      expect(getComputedStyle(plain).transitionProperty).to.equal('none');
      expect(getComputedStyle(plain).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('applies custom property hooks and layout rules for shared chrome singletons', async () => {
    const el = await fixture<TestSharedSheetHostA>(
      html`<lr-test-shared-sheet-a></lr-test-shared-sheet-a>`
    );
    await el.updateComplete;

    const toggle = el.shadowRoot!.querySelector<HTMLElement>("[part='data-table-toggle']")!;
    expect(getComputedStyle(toggle).backgroundColor).to.equal('rgb(44, 55, 66)');
    expect(getComputedStyle(toggle).cursor).to.equal('pointer');

    const resetZoom = el.shadowRoot!.querySelector<HTMLElement>("[part='reset-zoom-button']")!;
    expect(getComputedStyle(resetZoom).display).to.equal('inline-flex');
    expect(getComputedStyle(resetZoom).cursor).to.equal('pointer');

    const search = el.shadowRoot!.querySelector<HTMLElement>("[part='search']")!;
    expect(getComputedStyle(search).display).to.equal('flex');

    const retry = el.shadowRoot!.querySelector<HTMLElement>("[part='load-retry']")!;
    expect(getComputedStyle(retry).cursor).to.equal('pointer');

    const empty = el.shadowRoot!.querySelector<HTMLElement>("[part='empty']")!;
    expect(getComputedStyle(empty).textAlign).to.equal('center');

    const error = el.shadowRoot!.querySelector<HTMLElement>("[part='error']")!;
    expect(getComputedStyle(error).textAlign).to.equal('center');

    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[data-native-select-wrapper]')!;
    const select = wrapper.querySelector<HTMLSelectElement>('select')!;
    const chevron = wrapper.querySelector<HTMLElement>('[data-native-select-chevron]')!;
    expect(getComputedStyle(wrapper).position).to.equal('relative');
    expect(getComputedStyle(select).appearance).to.equal('none');
    expect(getComputedStyle(chevron).pointerEvents).to.equal('none');

    expect(limitNoticeStyles.cssText).to.include("[part='limit']");
    expect(emptyStateStyles.cssText).to.include("[part='empty']");
    expect(errorStateStyles.cssText).to.include("[part='error']");
    expect(listboxUnknownValueStyles.cssText).to.include('data-unknown');
  });
});
