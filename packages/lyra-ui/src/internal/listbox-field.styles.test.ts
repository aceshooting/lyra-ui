import { expect, fixture, html } from '@open-wc/testing';
import { css, LitElement, type CSSResult } from 'lit';
import { hoverUntilMatched, resetMouse } from '../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import { activeFill } from './interactive-control.styles.js';
import { listboxOptionChrome } from './listbox-field.styles.js';
import { formControlAdornments } from './form-control/chrome.styles.js';

class TestListboxHost extends LitElement {
  static override styles: CSSResult[] = [
    css`
      .probe {
        forced-color-adjust: none;
        background-color: Highlight;
        color: HighlightText;
      }
      [part='option'] {
        padding: 8px;
      }
      [part='option'][aria-selected='true'] {
        background: transparent;
        border-color: var(--lr-color-brand);
        color: var(--lr-color-brand);
      }
      [part='option']:where(:not([aria-disabled='true'])):hover,
      [part='option'][data-active] {
        background: var(--lr-color-brand-quiet);
      }
      [part='option']:where(:not([aria-disabled='true'])):active {
        background: ${activeFill('var(--lr-color-brand-quiet)')};
      }
      ${listboxOptionChrome}
    `,
  ];

  override render() {
    return html`
      <span class="probe"></span>
      <div part="option" id="plain">Plain<span part="option-sub">Quiet</span></div>
      <div part="option" id="selected" aria-selected="true">Selected<span part="option-sub">Sub</span></div>
      <div part="option" id="disabled" aria-selected="true" aria-disabled="true">Disabled<span part="option-sub">Sub</span></div>
      <span class="gray" style="color: GrayText"></span>
      <div part="option" id="active" data-active>Active<span part="option-sub">Sub</span></div>
      <div part="option" id="hoverable">Hover<span part="option-sub">Sub</span></div>
    `;
  }
}
customElements.define('lr-test-listbox-forced-colors', TestListboxHost);

describe('listboxOptionChrome forced-colors contrast', () => {
  it('paints Highlight fill and HighlightText (including option-sub) over (0,2,0) option rules', async () => {
    const el = await fixture<TestListboxHost>(html`<lr-test-listbox-forced-colors></lr-test-listbox-forced-colors>`);
    if (!(await enterForcedColors())) return;
    try {
      const probe = getComputedStyle(el.shadowRoot!.querySelector('.probe')!);
      const plain = getComputedStyle(el.shadowRoot!.querySelector('#plain')!);
      for (const id of ['#selected', '#active']) {
        const option = el.shadowRoot!.querySelector<HTMLElement>(id)!;
        const sub = option.querySelector<HTMLElement>("[part='option-sub']")!;
        const style = getComputedStyle(option);
        const subStyle = getComputedStyle(sub);
        expect([style.backgroundColor, style.color], `${id} contrast`).to.deep.equal([
          probe.backgroundColor,
          probe.color,
        ]);
        expect(style.backgroundColor, `${id} differs from plain`).to.not.equal(plain.backgroundColor);
        expect(subStyle.color, `${id} option-sub inherits HighlightText`).to.equal(probe.color);
      }

      const disabled = el.shadowRoot!.querySelector<HTMLElement>('#disabled')!;
      const gray = getComputedStyle(el.shadowRoot!.querySelector('.gray')!).color;
      const off = getComputedStyle(disabled);
      expect([off.opacity, off.color, getComputedStyle(disabled.firstElementChild!).color], 'disabled').to.deep.equal(['1', gray, gray]);
      expect(off.backgroundColor, 'disabled selection').to.not.equal(probe.backgroundColor);

      const hoverable = el.shadowRoot!.querySelector<HTMLElement>('#hoverable')!;
      await hoverUntilMatched(hoverable, 'hoverable option did not match :hover');
      const hovered = getComputedStyle(hoverable);
      const hoveredSub = getComputedStyle(hoverable.querySelector<HTMLElement>("[part='option-sub']")!);
      expect([hovered.backgroundColor, hovered.color], 'hovered option contrast').to.deep.equal([
        probe.backgroundColor,
        probe.color,
      ]);
      expect(hoveredSub.color, 'hovered option-sub inherits HighlightText').to.equal(probe.color);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('provides shared adornment mixins', async () => {
    const root = await fixture<HTMLDivElement>(html`<div>
      <style>
        ${formControlAdornments('40%').cssText}
      </style>
      <span part="start" id="adorn">Prefix</span>
    </div>`);
    expect(getComputedStyle(root.querySelector('#adorn')!).maxInlineSize).to.equal('40%');
  });
});
