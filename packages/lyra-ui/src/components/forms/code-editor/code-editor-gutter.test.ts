import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, nextFrame } from '@open-wc/testing';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';

function numberedSource(length: number): string {
  return Array.from({ length }, (_, index) => String(index)).join('\n');
}

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-code-editor', 'line-numbers');

it('positions gutter rows from an inherited line-height hook while a direct host value wins', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-code-editor-line-height: 2">
      <lr-code-editor
        value="one
two"
      ></lr-code-editor>
    </div>
  `);
  const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  const second =
    el.shadowRoot!.querySelectorAll<HTMLElement>('.gutter-line')[1]!;
  expect(getComputedStyle(second).insetBlockStart).to.equal('28px');

  el.style.setProperty('--lr-code-editor-line-height', '3');
  expect(getComputedStyle(second).insetBlockStart).to.equal('42px');
});

describe('lineNumbers', () => {
  it('renders the gutter by default', async () => {
    const el = (await fixture(
      html`<lr-code-editor value="one"></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(el.shadowRoot!.querySelectorAll('[part="gutter"]')).to.have.length(
      1,
    );
  });

  it('omits the gutter for a plain without-line-numbers attribute', async () => {
    const el = (await fixture(
      html`<lr-code-editor value="one" without-line-numbers></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(el.withoutLineNumbers).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part="gutter"]')).to.have.length(
      0,
    );
  });

  it('still omits the gutter via a property binding', async () => {
    const el = (await fixture(
      html`<lr-code-editor value="one" .withoutLineNumbers=${true}></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(el.shadowRoot!.querySelectorAll('[part="gutter"]')).to.have.length(
      0,
    );
  });
});

describe('retired line-numbers alias', () => {
  const gutters = (el: LyraCodeEditor) => el.shadowRoot!.querySelectorAll('[part="gutter"]').length;

  it('renders the canonical without-line-numbers and reflects it', async () => {
    await fixture(html`<lr-code-editor value="one" without-line-numbers></lr-code-editor>`);
    const unset = (await fixture(html`<lr-code-editor value="one"></lr-code-editor>`)) as LyraCodeEditor;
    expect(unset.withoutLineNumbers).to.equal(false);
    expect(unset.hasAttribute('without-line-numbers')).to.equal(false);
    expect(gutters(unset)).to.equal(1);
    unset.withoutLineNumbers = true;
    await unset.updateComplete;
    expect(unset.hasAttribute('without-line-numbers'), 'the canonical property reflects').to.equal(true);
  });

  it('ignores the removed spelling after the authored canonical attribute is removed', async () => {
    const el = (await fixture(
      html`<lr-code-editor value="one" without-line-numbers></lr-code-editor>`,
    )) as LyraCodeEditor;
    el.removeAttribute('without-line-numbers');
    await el.updateComplete;
    el.setAttribute('line-numbers', 'false');
    await el.updateComplete;
    expect(el.withoutLineNumbers).to.equal(false);
    expect(gutters(el)).to.equal(1);
    el.removeAttribute('line-numbers');
    await el.updateComplete;
    expect(el.withoutLineNumbers).to.equal(false);
    expect(el.hasAttribute('without-line-numbers')).to.equal(false);
    expect(gutters(el)).to.equal(1);
  });

  it('keeps the gutter when a line-numbers="false" attribute is set back to true', async () => {
    let el: LyraCodeEditor | undefined;
    el = (await fixture(
      html`<lr-code-editor value="one" line-numbers="false"></lr-code-editor>`,
    )) as LyraCodeEditor;
    // An unknown attribute stays author-owned and does not reflect into component state.
    expect(el.hasAttribute('line-numbers')).to.equal(true);
    el.setAttribute('line-numbers', '');
    await el.updateComplete;
    expect(el!.withoutLineNumbers).to.equal(false);
    expect(el!.hasAttribute('without-line-numbers')).to.equal(false);
    expect(gutters(el!)).to.equal(1);
  });
});

it("shifts the rendered gutter window in step with the editor's scroll position", async () => {
  const value = numberedSource(500);
  const el = (await fixture(
    html`<lr-code-editor .value=${value}></lr-code-editor>`,
  )) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(editor.scrollHeight).to.be.greaterThan(editor.clientHeight);
  expect(el.shadowRoot!.querySelectorAll('.gutter-line').length).to.equal(200);
  const firstLineBefore =
    el.shadowRoot!.querySelector('.gutter-line')!.textContent;
  expect(firstLineBefore).to.equal('1');

  const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight);
  expect(textarea.value).to.equal(value);
  expect(textarea.checkVisibility()).to.be.true;
  for (const index of [100, 300]) {
    editor.scrollTop = lineHeight * index;
    editor.dispatchEvent(new Event('scroll'));
    await nextFrame();
    await el.updateComplete;

    const rows = el.shadowRoot!.querySelectorAll<HTMLElement>('.gutter-line');
    expect(rows.length).to.equal(200);
    expect(Number(rows[0]!.textContent)).to.be.greaterThan(1);
    const lineNumber = String(index + 1);
    const visibleLine = Array.from(rows).find((line) => line.textContent === lineNumber);
    expect(visibleLine?.textContent).to.equal(lineNumber);
    const frameRect = editor.getBoundingClientRect();
    const visibleRect = visibleLine!.getBoundingClientRect();
    expect(visibleRect.bottom).to.be.greaterThan(frameRect.top);
    expect(visibleRect.top).to.be.lessThan(frameRect.bottom);
  }
});

it('ignores editor scroll while the gutter is disabled, leaving no window shift behind', async () => {
  const value = numberedSource(500);
  const el = (await fixture(
    html`<lr-code-editor
      .value=${value}
      without-line-numbers
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  editor.scrollTop = 5000;
  editor.dispatchEvent(new Event('scroll'));
  await el.updateComplete;

  // Re-enabling the gutter afterward proves the scroll was ignored while it was off: a shifted
  // window would start past line 1 instead.
  el.withoutLineNumbers = false;
  await el.updateComplete;
  const firstLine = el.shadowRoot!.querySelector('.gutter-line')!.textContent;
  expect(firstLine).to.equal('1');
});

it('bails out of the scroll-sync recompute without throwing when getComputedStyle is unavailable', async () => {
  const value = numberedSource(50);
  const el = (await fixture(
    html`<lr-code-editor .value=${value}></lr-code-editor>`,
  )) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  const originalGetComputedStyle = window.getComputedStyle;
  try {
    window.getComputedStyle = (() =>
      undefined) as unknown as typeof window.getComputedStyle;
    editor.scrollTop = 500;
    expect(() => editor.dispatchEvent(new Event('scroll'))).to.not.throw();
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
  }
  await el.updateComplete;
  // The unresolvable line-height bailed the recompute out before touching the window, so the
  // gutter still starts from line 1.
  const firstLine = el.shadowRoot!.querySelector('.gutter-line')!.textContent;
  expect(firstLine).to.equal('1');
});

it('bounds the line-number projection and skips all line splitting while the gutter is disabled', async function () {
  this.timeout(30000);
  const value = numberedSource(100_000);
  // Keep the native value and box, but leave the browser's 100,000-line text layout
  // out of the gutter projection check. The scroll tests exercise visible text.
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor class="large-source" .value=${value}>
      <style>
        lr-code-editor.large-source::part(textarea) {
          content-visibility: hidden;
        }
      </style>
    </lr-code-editor>
  `);
  expect(el.input!.value === value).to.be.true;
  expect(el.input!.getBoundingClientRect().height).to.be.greaterThan(0);
  expect(el.shadowRoot!.querySelectorAll('.gutter-line').length).to.equal(200);
  expect(
    el.shadowRoot!.querySelector('[part="gutter"]')!.textContent,
  ).to.contain('100000');
  expect(
    el.shadowRoot!.querySelector('[part="gutter"]')!.textContent!.length,
  ).to.be.lessThan(2_000);

  el.withoutLineNumbers = true;
  await el.updateComplete;
  const originalSplit = String.prototype.split;
  let splits = 0;
  const nextValue = `${value}\nlast`;
  type SplitSeparator =
    | string
    | RegExp
    | { [Symbol.split](string: string, limit?: number): string[] };
  const trackingSplit = function (
    this: string,
    separator: SplitSeparator,
    limit?: number,
  ): string[] {
    if (String(this) === nextValue && separator === '\n') splits++;
    return Reflect.apply(originalSplit, this, [separator, limit]);
  };
  String.prototype.split = trackingSplit;
  try {
    el.value = nextValue;
    await el.updateComplete;
  } finally {
    String.prototype.split = originalSplit;
  }
  expect(splits).to.equal(0);
  expect(el.input!.value === nextValue).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="gutter"]') === null).to.be.true;
});

it('gives the gutter the fill of the frame, and an opaque one with appearance="plain"', async () => {
  for (const appearance of ['outlined', 'filled', 'filled-outlined', 'accent', 'plain']) {
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor data-lr-theme-scope appearance=${appearance} value="a"
      style="--lr-color-surface: rgb(1, 2, 3); --lr-color-surface-raised: rgb(4, 5, 6); --lr-color-brand-quiet: rgb(7, 8, 9)"></lr-code-editor>`);
    const fill = (part: string) => getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!).backgroundColor;
    expect(fill('gutter'), appearance).to.equal(appearance === 'plain' ? 'rgb(1, 2, 3)' : fill('editor'));
  }
});
