import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import '../../lr-terminal.js';
import type { LyraTerminal } from '../../lr-terminal.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';

/** Lets <lr-virtual-list>'s asynchronous row measurement / range events settle after a write():
 *  waits for a rendered row, then a few frames for the per-row ResizeObserver batches. */
async function settleVirtualList(el: LyraTerminal): Promise<void> {
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  await list.updateComplete;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number]') !== null, 'virtual list rendered a row', { timeout: 3000 });
  for (let i = 0; i < 6; i++) await nextFrame();
}

describe('size / frame escape hatches', () => {
  // A terminal is routinely nested inside another bordered container (an lr-agent-run panel, a
  // message bubble) -- the same embedded-in-a-transcript positioning its agent-tools siblings
  // lr-result-card, lr-stack-trace, lr-task-list, and lr-thinking-panel all expose `compact` +
  // `frame="plain"` for. Without them the outer border/background doubles with no opt-out.
  const LOG = 'first line\nsecond line\nthird line';

  function base(el: LyraTerminal): HTMLElement {
    return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  }

  function toolbar(el: LyraTerminal): HTMLElement {
    return el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
  }

  /** The rendered lines live inside <lr-virtual-list>'s own shadow root (see the class doc's
   *  `line` csspart note), and the list's initial range/row measurement is still settling right
   *  after a write -- the same wait idiom the hover tests above use. */
  async function firstLine(el: LyraTerminal): Promise<HTMLElement> {
    await settleVirtualList(el);
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    return list.shadowRoot!.querySelector('[data-line-number="1"]') as HTMLElement;
  }

  it('defaults to size="m" and frame="card", keeping the card chrome', async () => {
    const el = (await fixture(html`<lr-terminal .content=${LOG}></lr-terminal>`)) as LyraTerminal;
    expect(el.size).to.equal('m');
    expect(el.frame).to.equal('card');
    expect(el.hasAttribute('compact')).to.be.false;
    expect(el.getAttribute('frame')).to.equal('card');
    const style = getComputedStyle(base(el));
    expect(style.borderTopStyle).to.equal('solid');
    expect(Number.parseFloat(style.borderTopWidth)).to.be.greaterThan(0);
    expect(Number.parseFloat(style.borderTopLeftRadius)).to.be.greaterThan(0);
    expect(style.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('tightens the toolbar padding and gap under size="s", behind retunable cssprops', async () => {
    const regular = (await fixture(
      html`<lr-terminal downloadable .content=${LOG}></lr-terminal>`,
    )) as LyraTerminal;
    const compact = (await fixture(
      html`<lr-terminal size="s" downloadable .content=${LOG}></lr-terminal>`,
    )) as LyraTerminal;
    expect(compact.getAttribute('size')).to.equal('s');

    const regularStyle = getComputedStyle(toolbar(regular));
    const compactStyle = getComputedStyle(toolbar(compact));
    expect(Number.parseFloat(compactStyle.paddingBlockStart)).to.be.lessThan(
      Number.parseFloat(regularStyle.paddingBlockStart),
    );
    expect(Number.parseFloat(compactStyle.paddingInlineStart)).to.be.lessThan(
      Number.parseFloat(regularStyle.paddingInlineStart),
    );
    expect(Number.parseFloat(compactStyle.columnGap)).to.be.lessThan(
      Number.parseFloat(regularStyle.columnGap),
    );

    // Behind inline var() fallbacks, so a transcript can retune every nested terminal at once
    // without restating the rule.
    compact.style.setProperty('--lr-terminal-compact-toolbar-padding', '1px 2px');
    compact.style.setProperty('--lr-terminal-compact-toolbar-gap', '3px');
    const retuned = getComputedStyle(toolbar(compact));
    expect(retuned.paddingBlockStart).to.equal('1px');
    expect(retuned.paddingInlineStart).to.equal('2px');
    expect(retuned.columnGap).to.equal('3px');

    // The dense size tier is a density knob, not a chrome knob -- the card border and background stay.
    expect(getComputedStyle(base(compact)).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(base(compact)).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it("tightens each rendered line's inline padding under size=\"s\", behind a retunable cssprop", async () => {
    const regular = (await fixture(html`<lr-terminal .content=${LOG}></lr-terminal>`)) as LyraTerminal;
    const compact = (await fixture(
      html`<lr-terminal size="s" .content=${LOG}></lr-terminal>`,
    )) as LyraTerminal;
    const regularPadding = Number.parseFloat(
      getComputedStyle(await firstLine(regular)).paddingInlineStart,
    );
    const compactLine = await firstLine(compact);
    expect(Number.parseFloat(getComputedStyle(compactLine).paddingInlineStart)).to.be.lessThan(
      regularPadding,
    );

    compact.style.setProperty('--lr-terminal-compact-line-padding-inline', '4px');
    expect(getComputedStyle(compactLine).paddingInlineStart).to.equal('4px');
  });

  it('drops the border, radius, and background under frame="plain", keeping the toolbar divider', async () => {
    const el = (await fixture(
      html`<lr-terminal frame="plain" downloadable .content=${LOG}></lr-terminal>`,
    )) as LyraTerminal;
    const style = getComputedStyle(base(el));
    expect(Number.parseFloat(style.borderTopWidth)).to.equal(0);
    expect(Number.parseFloat(style.borderTopLeftRadius)).to.equal(0);
    expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    // The toolbar/log divider is interior structure, not outer chrome -- same call task-list and
    // thinking-panel make for their own header/body divider.
    expect(Number.parseFloat(getComputedStyle(toolbar(el)).borderBlockEndWidth)).to.be.greaterThan(0);
  });

  it('restores the card chrome when frame goes back to "card"', async () => {
    const el = (await fixture(html`<lr-terminal .content=${LOG}></lr-terminal>`)) as LyraTerminal;
    el.frame = 'plain';
    await el.updateComplete;
    expect(Number.parseFloat(getComputedStyle(base(el)).borderTopWidth)).to.equal(0);
    el.frame = 'card';
    await el.updateComplete;
    expect(Number.parseFloat(getComputedStyle(base(el)).borderTopWidth)).to.be.greaterThan(0);
  });

  it('is accessible in the populated dense and plain states', async () => {
    const compact = await fixture(
      html`<lr-terminal size="s" downloadable .content=${LOG}></lr-terminal>`,
    );
    await expect(compact).to.be.accessible();
    const plain = await fixture(
      html`<lr-terminal frame="plain" downloadable .content=${LOG}></lr-terminal>`,
    );
    await expect(plain).to.be.accessible();
  });
});

describe('card chrome theming hooks', () => {
  const CHROME_LOG = 'first line\nsecond line';
  const part = (el: LyraTerminal, name: string) =>
    el.shadowRoot!.querySelector(`[part='${name}']`) as HTMLElement;

  it('repaints the card border and radius through --lr-terminal-border-color/-radius', async () => {
    const el = (await fixture(html`
      <lr-terminal
        downloadable
        .content=${CHROME_LOG}
        style="--lr-terminal-border-color: rgb(4, 5, 6); --lr-terminal-radius: 11px"
      ></lr-terminal>
    `)) as LyraTerminal;
    const chrome = getComputedStyle(part(el, 'base'));
    expect(chrome.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(chrome.borderTopLeftRadius).to.equal('11px');
    expect(getComputedStyle(part(el, 'toolbar')).borderBottomColor).to.equal('rgb(4, 5, 6)');
  });

  it('leaves the card paint byte-identical when the hooks are unset', async () => {
    const control = (await fixture(
      html`<lr-terminal downloadable .content=${CHROME_LOG}></lr-terminal>`,
    )) as LyraTerminal;
    const tokened = (await fixture(html`
      <lr-terminal
        downloadable
        .content=${CHROME_LOG}
        style="--lr-terminal-border-color: var(--lr-color-border-subtle); --lr-terminal-radius: var(--lr-radius)"
      ></lr-terminal>
    `)) as LyraTerminal;
    const unset = getComputedStyle(part(control, 'base'));
    const explicit = getComputedStyle(part(tokened, 'base'));
    expect(unset.borderTopColor).to.equal(explicit.borderTopColor);
    expect(unset.borderTopLeftRadius).to.equal(explicit.borderTopLeftRadius);
    expect(unset.borderTopLeftRadius).to.not.equal('0px');
    expect(getComputedStyle(part(control, 'toolbar')).borderBottomColor).to.equal(
      getComputedStyle(part(tokened, 'toolbar')).borderBottomColor,
    );
  });

  it('draws the card edge and divider on the subtle tier while toolbar buttons keep the control border', async () => {
    const el = (await fixture(html`
      <lr-terminal data-lr-theme-scope
        downloadable
        .content=${CHROME_LOG}
        style="--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-surface-border-subtle: rgb(7, 8, 9)"
      ></lr-terminal>
    `)) as LyraTerminal;
    expect(getComputedStyle(part(el, 'base')).borderTopColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(part(el, 'toolbar')).borderBottomColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(part(el, 'copy-button')).borderTopColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(part(el, 'download-button')).borderTopColor).to.equal('rgb(10, 20, 30)');
  });
});
