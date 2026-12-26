import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';
import {
  hoverUntilMatched,
  resetMouse,
  sendWheel,
} from '../../../../test/wtr-mouse.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';

it('lets a consumer retint hover and invalid editor borders independently', async () => {
  const el = (await fixture(html`
    <lr-code-editor
      style="--lr-code-editor-hover-border-color: rgb(1, 2, 3); --lr-code-editor-invalid-border-color: rgb(4, 5, 6)"
    ></lr-code-editor>
  `)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  try {
    await hoverUntilMatched(editor, 'editor frame never reported :hover');
    await waitUntil(
      () => getComputedStyle(editor).borderTopColor === 'rgb(1, 2, 3)',
      'editor hover border never eased to the configured colour',
    );
  } finally {
    await resetMouse();
  }
  el.setAttribute('data-invalid', '');
  await waitUntil(
    () => getComputedStyle(editor).borderTopColor === 'rgb(4, 5, 6)',
    'editor invalid border never eased to the configured colour',
  );
});

it('leaves the resting editor border and fill at the shared tokens when the hooks are unset', async () => {
  const el = (await fixture(html`<lr-code-editor></lr-code-editor>`)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  const sharedBorder = getComputedStyle(el).getPropertyValue('--lr-color-border').trim();
  const sharedFill = getComputedStyle(el).getPropertyValue('--lr-color-surface').trim();
  const borderProbe = document.createElement('div');
  borderProbe.style.color = sharedBorder;
  const fillProbe = document.createElement('div');
  fillProbe.style.color = sharedFill;
  el.shadowRoot!.append(borderProbe, fillProbe);
  const resolvedBorder = getComputedStyle(borderProbe).color;
  const resolvedFill = getComputedStyle(fillProbe).color;
  borderProbe.remove();
  fillProbe.remove();

  expect(getComputedStyle(editor).borderTopColor).to.equal(resolvedBorder);
  expect(getComputedStyle(editor).backgroundColor).to.equal(resolvedFill);
});

it('lets a consumer retint the resting editor border and fill through component hooks', async () => {
  const el = (await fixture(html`
    <lr-code-editor
      style="--lr-code-editor-border: rgb(1, 2, 3); --lr-code-editor-fill: rgb(4, 5, 6)"
    ></lr-code-editor>
  `)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  expect(getComputedStyle(editor).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(editor).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('paints no box-shadow on the editor frame by default', async () => {
  const el = (await fixture(html`<lr-code-editor></lr-code-editor>`)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  expect(getComputedStyle(editor).boxShadow).to.equal('none');
});

it('paints the shared focus-halo hook on the editor frame once the inner textarea is focused', async () => {
  const el = (await fixture(html`
    <lr-code-editor style="--lr-form-control-focus-shadow: 0 0 0 3px rgb(20, 22, 24)"></lr-code-editor>
  `)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  textarea.focus();
  await waitUntil(
    () => getComputedStyle(editor).boxShadow.includes('rgb(20, 22, 24)'),
    'the editor frame never painted the halo once its textarea was focused',
  );
});

it('exposes --lr-code-editor-radius, defaulting to the shared radius token', async () => {
  const el = (await fixture(html`<lr-code-editor></lr-code-editor>`)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  const sharedRadius = getComputedStyle(el).getPropertyValue('--lr-radius').trim();
  const radiusProbe = document.createElement('div');
  radiusProbe.style.marginTop = sharedRadius;
  el.shadowRoot!.append(radiusProbe);
  const resolvedRadius = getComputedStyle(radiusProbe).marginTop;
  radiusProbe.remove();

  expect(getComputedStyle(editor).borderTopLeftRadius).to.equal(resolvedRadius);
});

it('lets a consumer retune the editor frame corner radius with no ::part(editor) rule', async () => {
  const el = (await fixture(html`
    <lr-code-editor style="--lr-code-editor-radius: 3px"></lr-code-editor>
  `)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  expect(getComputedStyle(editor).borderTopLeftRadius).to.equal('3px');
});

it('reads the theme-level scrollbar hook on the editor scrollport, defaulting to auto', async () => {
  const el = (await fixture(html`<lr-code-editor></lr-code-editor>`)) as LyraCodeEditor;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  const computed = getComputedStyle(editor);
  expect(readScrollbarWidth(editor, '[part="editor"]')).to.equal('auto');
  expect(computed.scrollbarGutter).to.equal('auto');
  expect(readScrollbarColor(editor) ?? 'auto').to.equal('auto');
});

it('lets a --lr-theme-scrollbar-width/-gutter ancestor override retune the editor scrollport', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable; --lr-theme-scrollbar-color: rgb(255, 0, 0) rgb(0, 0, 255)">
      <lr-code-editor></lr-code-editor>
    </div>
  `);
  const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  await el.updateComplete;
  const editor = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  const computed = getComputedStyle(editor);
  expect(readScrollbarWidth(editor, '[part="editor"]')).to.equal('thin');
  expect(computed.scrollbarGutter).to.equal('stable');
  const color = readScrollbarColor(editor);
  if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
  else expect(color).to.equal('rgb(255, 0, 0) rgb(0, 0, 255)');
});

it('falls back from an invalid runtime resize value without injecting declarations', async () => {
  const el = await fixture<LyraCodeEditor>(
    html`<lr-code-editor></lr-code-editor>`,
  );
  el.resize = 'vertical;position:fixed' as unknown as LyraCodeEditor['resize'];
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  expect(textarea.style.resize).to.equal('both');
  expect(textarea.style.position).to.equal('');
  el.resize = 'horizontal';
  await el.updateComplete;
  expect(textarea.style.resize).to.equal('horizontal');
});

it('auto-grows the textarea\'s block size to fit its content while resize is "auto"', async () => {
  const el = (await fixture(
    html`<lr-code-editor resize="auto" value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.style.resize).to.equal('none');
  expect(textarea.style.overflowY).to.equal('hidden');
  const firstBlockSize = parseFloat(textarea.style.blockSize);
  expect(firstBlockSize).to.be.greaterThan(0);

  el.value = 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\nten';
  await el.updateComplete;
  const grownBlockSize = parseFloat(textarea.style.blockSize);
  expect(grownBlockSize).to.be.greaterThan(firstBlockSize);
});

it('clears auto-grow inline geometry when resize changes away from auto', async () => {
  const el = (await fixture(
    html`<lr-code-editor
      resize="auto"
      value="one
two
three
four"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.style.blockSize).to.not.equal('');
  expect(textarea.style.overflowY).to.equal('hidden');

  el.resize = 'vertical';
  await el.updateComplete;

  expect(textarea.style.blockSize).to.equal('');
  expect(textarea.style.overflowY).to.equal('');
  expect(textarea.style.resize).to.equal('vertical');
});

it('keeps capped auto-grown content scrollable instead of clipping it', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <style>
        lr-code-editor.capped::part(textarea) {
          max-block-size: 40px;
        }
      </style>
      <lr-code-editor
        class="capped"
        resize="auto"
        style="--lr-code-editor-min-block-size: 0px"
        value="one&#10;two&#10;three&#10;four&#10;five&#10;six"
      ></lr-code-editor>
    </div>
  `);
  const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;

  expect(textarea.getBoundingClientRect().height).to.be.at.most(40);
  expect(textarea.scrollHeight).to.be.greaterThan(textarea.clientHeight);
  expect(textarea.style.overflowY).to.equal('auto');
});

it('lets CSS resolve a percentage max-block-size against its containing block', async () => {
  const value = Array.from(
    { length: 30 },
    (_entry, index) => `line ${index + 1}`,
  ).join('\n');
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px">
      <style>
        lr-code-editor.percentage-cap::part(editor) {
          block-size: 200px;
          flex: none;
          grid-template-rows: minmax(0, 1fr);
        }
        lr-code-editor.percentage-cap::part(textarea) {
          max-block-size: 50%;
        }
      </style>
      <lr-code-editor
        class="percentage-cap"
        resize="auto"
        style="--lr-code-editor-min-block-size: 0px"
        .value=${value}
      ></lr-code-editor>
    </div>
  `);
  const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  await el.updateComplete;
  const editor = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;

  expect(getComputedStyle(textarea).maxBlockSize).to.equal('50%');
  expect(textarea.getBoundingClientRect().height).to.be.closeTo(
    editor.clientHeight / 2,
    2,
  );
  expect(textarea.scrollHeight).to.be.greaterThan(textarea.clientHeight);
  expect(textarea.style.overflowY).to.equal('auto');
});

it('skips the auto-grow measurement without throwing when getComputedStyle is unavailable', async () => {
  const el = (await fixture(
    html`<lr-code-editor resize="auto" value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  const originalGetComputedStyle = window.getComputedStyle;
  try {
    window.getComputedStyle = (() =>
      undefined) as unknown as typeof window.getComputedStyle;
    expect(() => {
      el.value = 'one\ntwo\nthree\nfour';
    }).to.not.throw();
    await el.updateComplete;
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
  }
  // `fitToContent()` resets blockSize to 'auto' before measuring, then bails out of the
  // border-aware recompute -- so it never advances past that reset.
  expect(textarea.style.blockSize).to.equal('auto');
});

it('treats an unparseable border measurement as zero while auto-growing', async () => {
  const el = (await fixture(
    html`<lr-code-editor resize="auto" value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  const originalGetComputedStyle = window.getComputedStyle;
  try {
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (target === textarea) {
        return {
          borderBlockStartWidth: 'not-a-number',
          borderBlockEndWidth: 'not-a-number',
        } as unknown as CSSStyleDeclaration;
      }
      return originalGetComputedStyle(target, pseudo ?? undefined);
    }) as typeof window.getComputedStyle;
    el.value = 'one\ntwo\nthree';
    await el.updateComplete;
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
  }
  // An unparseable border width must fall back to 0, not poison the sum into "NaNpx" (which the
  // CSSOM silently rejects, leaving the stale 'auto' reset in place instead of a real size).
  expect(textarea.style.blockSize).to.match(/^\d+(\.\d+)?px$/);
});

it('fills a bounded parent through the host, form-control, editor, and textarea chain', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="block-size: 320px; inline-size: 320px">
      <lr-code-editor style="block-size: 100%" value="const answer = 42;"></lr-code-editor>
    </div>
  `);
  const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  const formControl = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="form-control"]',
  )!;
  const editor = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  const expected = wrapper.getBoundingClientRect().height;

  for (const [name, node] of [
    ['host', el],
    ['form control', formControl],
    ['editor', editor],
  ] as const) {
    expect(
      node.getBoundingClientRect().height,
      `${name} participates in the full-height chain`,
    ).to.be.closeTo(expected, 1);
  }
  expect(
    textarea.getBoundingClientRect().height,
    'the textarea fills the editor content box without covering its border',
  ).to.be.closeTo(editor.clientHeight, 1);
});

it("colors the textarea's placeholder text instead of leaving the UA default", async () => {
  // Rendered-fixture proof, not a stylesheet-source regex: read the pseudo-element's real computed
  // color and confirm it matches --lr-color-text-quiet (via the hint part, which uses that same
  // token) while differing from the textarea's own regular text color -- a selector typo or
  // specificity loss would leave the UA default and fail both comparisons.
  const el = (await fixture(
    html`<lr-code-editor
      placeholder="Type code"
      hint="Quiet reference"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const placeholderColor = getComputedStyle(textarea, '::placeholder').color;
  const quietColor = getComputedStyle(hint).color;
  const textareaColor = getComputedStyle(textarea).color;
  expect(placeholderColor).to.not.equal('');
  expect(placeholderColor).to.equal(quietColor);
  expect(placeholderColor).to.not.equal(textareaColor);
});

it('reflects the language styling hook and restores its empty default on removal', async () => {
  const el = await fixture<LyraCodeEditor>(
    html`<lr-code-editor language="typescript"></lr-code-editor>`,
  );
  expect(el.language).to.equal('typescript');
  expect(el.getAttribute('language')).to.equal('typescript');
  el.language = 'rust';
  await el.updateComplete;
  expect(el.getAttribute('language')).to.equal('rust');
  el.removeAttribute('language');
  await el.updateComplete;
  expect(el.language).to.equal('');
  expect(el.hasAttribute('language')).to.be.false;
});

// -- size: parity with lr-textarea's own six-step ladder (see textarea.test.ts's identical
// describe block) -- lr-code-editor had no `size` property at all before this.
describe('lr-code-editor size', () => {
  const textareaOf = (el: LyraCodeEditor) =>
    el.shadowRoot!.querySelector('[part="textarea"]') as HTMLElement;
  const gutterOf = (el: LyraCodeEditor) =>
    el.shadowRoot!.querySelector('[part="gutter"]') as HTMLElement;
  const editorOf = (el: LyraCodeEditor) =>
    el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;

  it('defaults to size "m" and reflects the attribute', async () => {
    const el = await fixture<LyraCodeEditor>(
      html`<lr-code-editor></lr-code-editor>`,
    );
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    const sized = await fixture<LyraCodeEditor>(
      html`<lr-code-editor size="s"></lr-code-editor>`,
    );
    expect(sized.size).to.equal('s');
    expect(sized.getAttribute('size')).to.equal('s');
  });

  it('uses the shared field padding and font size at the default tier and tightens them at "xs"', async () => {
    const mEl = await fixture<LyraCodeEditor>(
      html`<lr-code-editor value="one"></lr-code-editor>`,
    );
    const xsEl = await fixture<LyraCodeEditor>(
      html`<lr-code-editor value="one" size="xs"></lr-code-editor>`,
    );
    const m = getComputedStyle(textareaOf(mEl));
    const xs = getComputedStyle(textareaOf(xsEl));
    expect(m.paddingTop).to.equal('8px');
    expect(m.fontSize).to.equal('14px');
    expect(parseFloat(xs.paddingTop)).to.be.below(parseFloat(m.paddingTop));
    expect(parseFloat(xs.fontSize)).to.be.below(parseFloat(m.fontSize));
  });

  it('uses the small space token at medium size and honors both levels of padding override', async () => {
    for (const size of ['m', 'medium'] as const) {
      const el = await fixture<LyraCodeEditor>(html`<lr-code-editor size=${size}
        style="--lr-space-s: 7px; --lr-space-m: 19px"></lr-code-editor>`);
      const padding = () => getComputedStyle(textareaOf(el)).paddingTop;
      expect(padding()).to.equal('7px');
      el.style.setProperty('--lr-form-control-padding-inline', '11px');
      expect(padding()).to.equal('11px');
      el.style.setProperty('--lr-code-editor-padding', '13px');
      expect(padding()).to.equal('13px');
    }
  });

  it('grows padding/font-size/min-block-size at "xl" beyond the default tier', async () => {
    const mEl = await fixture<LyraCodeEditor>(
      html`<lr-code-editor value="one"></lr-code-editor>`,
    );
    const xlEl = await fixture<LyraCodeEditor>(
      html`<lr-code-editor value="one" size="xl"></lr-code-editor>`,
    );
    const m = getComputedStyle(textareaOf(mEl));
    const xl = getComputedStyle(textareaOf(xlEl));
    expect(parseFloat(xl.paddingTop)).to.be.above(parseFloat(m.paddingTop));
    expect(parseFloat(xl.fontSize)).to.be.above(parseFloat(m.fontSize));
    expect(parseFloat(getComputedStyle(editorOf(xlEl)).minHeight)).to.be.above(
      parseFloat(getComputedStyle(editorOf(mEl)).minHeight),
    );
  });

  it('keeps the gutter font-size in step with the textarea so line numbers stay aligned', async () => {
    const el = await fixture<LyraCodeEditor>(
      html`<lr-code-editor
        value="one
two"
        size="l"
      ></lr-code-editor>`,
    );
    expect(getComputedStyle(gutterOf(el)).fontSize).to.equal(
      getComputedStyle(textareaOf(el)).fontSize,
    );
  });

  it('accepts the Web Awesome/Shoelace "small"/"large" spellings and renders them identically to "s"/"l"', async () => {
    const small = await fixture<LyraCodeEditor>(
      html`<lr-code-editor value="one" size="small"></lr-code-editor>`,
    );
    const s = await fixture<LyraCodeEditor>(
      html`<lr-code-editor value="one" size="s"></lr-code-editor>`,
    );
    expect(getComputedStyle(textareaOf(small)).fontSize).to.equal(
      getComputedStyle(textareaOf(s)).fontSize,
    );
    expect(getComputedStyle(textareaOf(small)).paddingTop).to.equal(
      getComputedStyle(textareaOf(s)).paddingTop,
    );
  });
});

it('keeps long code in its editor scrollport inside an exact 320px RTL allocation', async () => {
  const long = 'LocalizedUnbrokenCodeEditorChrome'.repeat(32);
  const code = `const payload = '${'unbrokenSourceToken'.repeat(96)}';`;
  const wrapper = await fixture<HTMLElement>(html`
    <div
      dir="rtl"
      style="inline-size:320px;max-inline-size:320px;overflow:auto"
    >
      <lr-code-editor
        label=${long}
        hint=${long}
        resize="none"
        .value=${code}
        style="max-inline-size:100%"
      ></lr-code-editor>
    </div>
  `);
  const editor = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  const frame =
    editor.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
  const textarea =
    editor.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(frame.scrollWidth).to.be.greaterThan(frame.clientWidth);
  expect(textarea.scrollWidth - textarea.clientWidth).to.be.at.most(1);
  expect(getComputedStyle(frame).overflowX).to.equal('auto');
});

it('uses the editor as the only 200px scrollport for a 4,883-character source in LTR and RTL', async () => {
  // One long line establishes inline overflow; the trailing newlines give the editor a real block
  // scroll range without changing the exact source-size boundary this contract protects.
  const source = `${'x'.repeat(4_803)}${'\n'.repeat(80)}`;
  expect(source.length).to.equal(4_883);

  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 200px; block-size: 160px">
        <lr-code-editor
          resize="none"
          style="
            block-size: 100%;
            --lr-code-editor-padding-block-start: 9px;
            --lr-code-editor-padding-block-end: 15px;
            --lr-code-editor-padding-inline-start: 19px;
            --lr-code-editor-padding-inline-end: 7px;
          "
          .value=${source}
        ></lr-code-editor>
      </div>
    `);
    const editor = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
    const frame =
      editor.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
    const textarea = editor.input!;
    const gutter =
      editor.shadowRoot!.querySelector<HTMLElement>('[part="gutter"]')!;
    const measure =
      editor.shadowRoot!.querySelector<HTMLElement>('.editor-measure')!;

    expect(measure.getAttribute('aria-hidden')).to.equal('true');
    expect(measure.hasAttribute('part')).to.equal(false);

    expect(
      frame.scrollWidth,
      `${direction} editor must own inline overflow`,
    ).to.be.greaterThan(frame.clientWidth);
    expect(
      frame.scrollHeight,
      `${direction} editor must own block overflow`,
    ).to.be.greaterThan(frame.clientHeight);
    expect(
      textarea.scrollWidth - textarea.clientWidth,
      `${direction} native textarea must not retain a horizontal scroll range`,
    ).to.be.at.most(1);
    editor.setSelectionRange(12, 36, 'forward');
    for (const left of [frame.scrollWidth, -frame.scrollWidth]) {
      editor.scrollPosition({ top: frame.scrollHeight, left });
      if (Math.abs(frame.scrollLeft) > 1) break;
    }
    const position = editor.scrollPosition();
    expect(position).to.deep.equal({
      top: frame.scrollTop,
      left: frame.scrollLeft,
    });
    expect(
      Math.abs(frame.scrollLeft),
      `${direction} public scroll API moves the frame`,
    ).to.be.greaterThan(1);
    expect(
      frame.scrollTop,
      `${direction} public scroll API moves the frame`,
    ).to.be.greaterThan(1);
    expect(editor.selectionStart).to.equal(12);
    expect(editor.selectionEnd).to.equal(36);
    expect(editor.selectionDirection).to.equal('forward');

    const frameRect = frame.getBoundingClientRect();
    if (direction === 'ltr') {
      await waitUntil(
        () => Math.abs(gutter.getBoundingClientRect().left - frameRect.left) <= 1,
        'the LTR gutter remains pinned at the frame edge',
      );
    } else {
      await waitUntil(
        () => Math.abs(gutter.getBoundingClientRect().right - frameRect.right) <= 1,
        'the RTL gutter remains pinned at the frame edge',
      );
    }

    editor.scrollPosition({ top: 0, left: direction === 'rtl' ? -frame.scrollWidth : 0 });
    const initialCaretScroll = frame.scrollLeft;
    textarea.setSelectionRange(4_803, 4_803);
    textarea.focus();
    await waitUntil(
      () => Math.abs(frame.scrollLeft - initialCaretScroll) > 1,
      `${direction} moving the native caret to the long-line end scrolls the editor frame`,
    );

    editor.scrollPosition({ top: 0, left: 0 });
    let sawTrustedWheel = false;
    frame.addEventListener('wheel', (event) => {
      sawTrustedWheel ||= event.isTrusted;
    });
    try {
      await hoverUntilMatched(frame, `${direction} editor frame never reported :hover`);
      await sendWheel({ deltaX: direction === 'rtl' ? -160 : 160 });
      await waitUntil(
        () => sawTrustedWheel && Math.abs(frame.scrollLeft) > 1,
        `${direction} native wheel input scrolls the editor frame`,
      );
    } finally {
      await resetMouse();
    }

    editor.setRangeText('edited', 12, 36, 'select');
    await editor.updateComplete;
    expect(editor.value.slice(12, 18)).to.equal('edited');
    expect(editor.selectionStart).to.equal(12);
    expect(editor.selectionEnd).to.equal(18);
  }
});

describe('unsized host in a stretched grid row', () => {
  it('stays content-sized beside siblings, while an explicit host size still fills', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 400px">
        <div style="display: grid">
          <div class="row">
            <div style="block-size: 40px"></div>
            <lr-code-editor class="subject" value="const answer = 42;"></lr-code-editor>
            <div style="block-size: 40px"></div>
          </div>
        </div>
        <lr-code-editor class="reference" value="const answer = 42;"></lr-code-editor>
        <div class="bounded" style="block-size: 480px">
          <lr-code-editor
            class="filled"
            style="block-size: 100%"
            value="const answer = 42;"
          ></lr-code-editor>
        </div>
      </div>
    `);
    const subject = wrapper.querySelector<HTMLElement>('.subject')!;
    const reference = wrapper.querySelector<HTMLElement>('.reference')!;
    const filled = wrapper.querySelector<HTMLElement>('.filled')!;
    await Promise.all(
      [subject, reference, filled].map((el) => (el as LyraCodeEditor).updateComplete),
    );
    expect(
      subject.getBoundingClientRect().height,
      'unsized host ignores sibling height',
    ).to.be.closeTo(reference.getBoundingClientRect().height, 1);
    expect(filled.getBoundingClientRect().height, 'explicitly sized host fills').to.be.closeTo(
      480,
      1,
    );
  });

  it('coalesces rapid scroll bursts per frame and reads scroll position ahead of gutter transform writes', async () => {
    const lines = Array.from({ length: 80 }, (_, index) => `const line_${index} = '${'x'.repeat(120)}';`).join('\n');
    const el = await fixture<LyraCodeEditor>(html`
      <lr-code-editor wrap="off" style="display:block;inline-size:240px;block-size:180px" .value=${lines}></lr-code-editor>
    `);
    await el.updateComplete;
    await nextFrame();

    const editor = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
    const gutter = el.shadowRoot!.querySelector<HTMLElement>('[part="gutter"]')!;
    const order: Array<'read' | 'write'> = [];
    const scrollLeftDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft')!;
    let gutterWrites = 0;
    Object.defineProperty(editor, 'scrollLeft', {
      configurable: true,
      get() {
        order.push('read');
        return scrollLeftDesc.get!.call(this) as number;
      },
      set(value: number) {
        scrollLeftDesc.set!.call(this, value);
      },
    });
    const origSetProp = gutter.style.setProperty.bind(gutter.style);
    gutter.style.setProperty = (name: string, value: string | null, priority?: string): void => {
      if (name === '--_lr-code-editor-gutter-scroll-translation') {
        gutterWrites += 1;
        order.push('write');
      }
      origSetProp(name, value, priority);
    };
    try {
      for (let step = 1; step <= 10; step += 1) {
        editor.scrollLeft = step * 12;
        editor.dispatchEvent(new Event('scroll'));
      }
      expect(gutterWrites, 'scroll burst defers writes to the animation frame').to.equal(0);
      await nextFrame();
      await el.updateComplete;
      expect(gutterWrites, '10 scroll events in one turn coalesce into a single gutter write').to.equal(1);
      expect(order.lastIndexOf('read'), 'scroll geometry reads finish before gutter writes').to.be.lessThan(order.indexOf('write'));
    } finally {
      delete (editor as Partial<Record<string, unknown>>)['scrollLeft'];
      gutter.style.setProperty = origSetProp;
    }
  });
});
