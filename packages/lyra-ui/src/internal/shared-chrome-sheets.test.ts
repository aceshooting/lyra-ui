import { expect, fixture, html } from '@open-wc/testing';
import { css, LitElement, type CSSResultGroup } from 'lit';
import { setReducedMotion } from '../../test/wtr-media.js';
import { LyraElement } from './lyra-element.js';
import '../components/lr-lite-chart.js';
import '../components/lr-chart.js';
import '../components/lr-box-plot.js';
import '../components/lr-button.js';
import { chartTokens } from './specialist-host-tokens.styles.js';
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
  it('composeStyleGroup returns one flattened CSSResult with exact cascade order and deduplication', () => {
    expect(composedGroup.cssText).to.include('.probe-box');
    expect(composedGroup.cssText).to.include('.probe-accent');
    expect(composedGroup.styleSheet).to.be.instanceOf(CSSStyleSheet);
    // Order preservation + last-occurrence-wins deduplication + nested array + native CSSStyleSheet support.
    const nativeSheet = new CSSStyleSheet();
    nativeSheet.replaceSync('.native-a { color: red; } .native-b { color: blue; }');
    const first = css`.order { color: rgb(1, 2, 3); }`;
    const second = css`.order { color: rgb(4, 5, 6); }`;
    const merged = composeStyleGroup([first, second], first, nativeSheet);
    expect(merged.cssText.indexOf('rgb(4, 5, 6)')).to.be.lessThan(merged.cssText.indexOf('rgb(1, 2, 3)'));
    expect(merged.cssText).to.include('.native-a');
    expect(merged.cssText).to.include('.native-b');
    expect(composeStyleGroup(css``, {} as unknown as CSSResultGroup).cssText).to.equal('');
  });

  it('flattens composeStyleGroup into one sheet for composed callers while keeping shared sheets shared', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-lite-chart></lr-lite-chart>
        <lr-chart></lr-chart>
        <lr-box-plot></lr-box-plot>
        <lr-button>Save</lr-button>
      </div>
    `);
    const liteChart = root.querySelector('lr-lite-chart') as LyraElement;
    const chart = root.querySelector('lr-chart') as LyraElement;
    const boxPlot = root.querySelector('lr-box-plot') as LyraElement;
    const button = root.querySelector('lr-button') as LyraElement;
    await Promise.all([
      liteChart.updateComplete,
      chart.updateComplete,
      boxPlot.updateComplete,
      button.updateComplete,
    ]);

    const liteSheets = liteChart.shadowRoot!.adoptedStyleSheets;
    const chartSheets = chart.shadowRoot!.adoptedStyleSheets;
    const boxPlotSheets = boxPlot.shadowRoot!.adoptedStyleSheets;
    const buttonSheets = button.shadowRoot!.adoptedStyleSheets;

    // lr-lite-chart drops from 13 adoptedStyleSheets to 6; lr-box-plot drops from 12 to 6.
    expect(liteSheets.length).to.be.at.most(6);
    expect(boxPlotSheets.length).to.equal(6);
    // Shared sheets (hostTokens, chartTokens) stay identical references across components.
    expect(liteSheets[0] === hostTokens.styleSheet).to.equal(true);
    expect(buttonSheets[0] === hostTokens.styleSheet).to.equal(true);
    expect(liteSheets[1] === chartTokens.styleSheet).to.equal(true);
    expect(chartSheets[1] === chartTokens.styleSheet).to.equal(true);
    expect(boxPlotSheets[1] === chartTokens.styleSheet).to.equal(true);
    // chartSurfaceStyles (a composeStyleGroup) is one single shared sheet across lr-chart and lr-box-plot.
    expect(chartSheets[2] === boxPlotSheets[2]).to.equal(true);
  });

  it('preserves subclass style overrides over a composeStyleGroup base', async () => {
    const baseGroup = composeStyleGroup(
      css`.swatch { color: rgb(10, 20, 30); background-color: rgb(1, 2, 3); }`,
      css`.swatch { color: rgb(40, 50, 60); }`,
    );
    class BaseComposed extends LyraElement {
      static override styles: CSSResultGroup = [LyraElement.styles, baseGroup];
      override render() {
        return html`<span class="swatch">Base</span>`;
      }
    }
    class SubComposed extends BaseComposed {
      static override styles: CSSResultGroup = [
        BaseComposed.styles,
        css`.swatch { color: rgb(70, 80, 90); }`,
      ];
    }
    customElements.define('lr-test-composed-base', BaseComposed);
    customElements.define('lr-test-composed-sub', SubComposed);
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-test-composed-base></lr-test-composed-base>
        <lr-test-composed-sub></lr-test-composed-sub>
      </div>
    `);
    const baseEl = wrap.querySelector('lr-test-composed-base') as BaseComposed;
    const subEl = wrap.querySelector('lr-test-composed-sub') as SubComposed;
    await Promise.all([baseEl.updateComplete, subEl.updateComplete]);
    expect(baseEl.shadowRoot!.adoptedStyleSheets.length).to.equal(2);
    expect(subEl.shadowRoot!.adoptedStyleSheets.length).to.equal(3);
    expect(getComputedStyle(baseEl.shadowRoot!.querySelector('.swatch')!).color).to.equal('rgb(40, 50, 60)');
    expect(getComputedStyle(subEl.shadowRoot!.querySelector('.swatch')!).color).to.equal('rgb(70, 80, 90)');
    expect(getComputedStyle(subEl.shadowRoot!.querySelector('.swatch')!).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('keeps exact cascade position when a sheet appears both inside a composeStyleGroup and beside it', async () => {
    const shared = css`.probe { color: rgb(11, 22, 33); background-color: rgb(1, 1, 1); }`;
    const inside = css`.probe { color: rgb(44, 55, 66); }`;
    const middle = css`.probe { color: rgb(77, 88, 99); background-color: rgb(2, 2, 2); }`;
    const groupSB = composeStyleGroup(shared, inside);
    const groupBS = composeStyleGroup(inside, shared);

    // Case 1: [group(S, B), S] -> S beside the group after it overrides B.
    class AfterGroupHost extends LyraElement {
      static override styles: CSSResultGroup = [LyraElement.styles, groupSB, shared];
      override render() { return html`<span class="probe">A</span>`; }
    }
    // Case 2: [S, C, group(S, B)] -> S inside the group overrides C's background, and B overrides S's color.
    class BeforeGroupHost extends LyraElement {
      static override styles: CSSResultGroup = [LyraElement.styles, shared, middle, groupSB];
      override render() { return html`<span class="probe">B</span>`; }
    }
    // Case 3: [group(B, S), C, S] -> S after C overrides both C and B.
    class SplitGroupHost extends LyraElement {
      static override styles: CSSResultGroup = [LyraElement.styles, groupBS, middle, shared];
      override render() { return html`<span class="probe">C</span>`; }
    }
    customElements.define('lr-test-cascade-after-group', AfterGroupHost);
    customElements.define('lr-test-cascade-before-group', BeforeGroupHost);
    customElements.define('lr-test-cascade-split-group', SplitGroupHost);

    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-test-cascade-after-group></lr-test-cascade-after-group>
        <lr-test-cascade-before-group></lr-test-cascade-before-group>
        <lr-test-cascade-split-group></lr-test-cascade-split-group>
      </div>
    `);
    const afterEl = wrap.querySelector('lr-test-cascade-after-group') as AfterGroupHost;
    const beforeEl = wrap.querySelector('lr-test-cascade-before-group') as BeforeGroupHost;
    const splitEl = wrap.querySelector('lr-test-cascade-split-group') as SplitGroupHost;
    await Promise.all([afterEl.updateComplete, beforeEl.updateComplete, splitEl.updateComplete]);

    const afterStyle = getComputedStyle(afterEl.shadowRoot!.querySelector('.probe')!);
    expect(afterStyle.color).to.equal('rgb(11, 22, 33)');
    expect(afterStyle.backgroundColor).to.equal('rgb(1, 1, 1)');

    const beforeStyle = getComputedStyle(beforeEl.shadowRoot!.querySelector('.probe')!);
    expect(beforeStyle.color).to.equal('rgb(44, 55, 66)');
    expect(beforeStyle.backgroundColor).to.equal('rgb(1, 1, 1)');

    const splitStyle = getComputedStyle(splitEl.shadowRoot!.querySelector('.probe')!);
    expect(splitStyle.color).to.equal('rgb(11, 22, 33)');
    expect(splitStyle.backgroundColor).to.equal('rgb(1, 1, 1)');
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
    expect(sheetsA.includes(composedGroup.styleSheet!)).to.equal(true);
    expect(sheetsB.includes(composedGroup.styleSheet!)).to.equal(true);
    expect(sheetsA.includes(chartDataTableToggleStyles.styleSheet!)).to.equal(true);
    expect(sheetsB.includes(chartDataTableToggleStyles.styleSheet!)).to.equal(true);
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
