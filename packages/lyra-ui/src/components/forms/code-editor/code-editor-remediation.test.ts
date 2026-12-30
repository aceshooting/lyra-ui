import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';

function descriptions(owner: HTMLElement): string[] {
  return Reflect.has(owner, 'ariaDescribedByElements')
    ? Array.from(owner.ariaDescribedByElements ?? []).map((element) => element.id)
    : owner.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
}

for (const [attribute, property, part] of [
  ['label', 'label', 'form-control-label'],
  ['hint', 'hint', 'hint'],
  ['error-text', 'errorText', 'error'],
] as const) {
  it(`renders safely after removing ${attribute}, restoring the empty default and later values`, async () => {
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor></lr-code-editor>`);
    el.setAttribute(attribute, 'Supplied content');
    await el.updateComplete;
    el.removeAttribute(attribute);
    let failure: unknown;
    try { await el.updateComplete; } catch (error) { failure = error; }
    expect(failure instanceof Error ? failure.message : failure).to.equal(undefined);
    expect(el[property]).to.equal('');
    const chrome = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!;
    expect(chrome.hidden).to.equal(true);
    el.setAttribute(attribute, '');
    await el.updateComplete;
    expect(el[property]).to.equal('');
    expect(chrome.hidden).to.equal(true);
    el.setAttribute(attribute, 'Recovered content');
    await el.updateComplete;
    expect(chrome.hidden).to.equal(false);
    expect(chrome.textContent).to.include('Recovered content');
  });
}

it('projects live external descriptions before textarea guidance without losing local updates', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <span id="editor-first">External guidance</span>
    <lr-code-editor aria-describedby="editor-first editor-late editor-first" hint="Local hint" error-text="Local error"></lr-code-editor>
  </div>`);
  const el = wrapper.querySelector('lr-code-editor')!;
  const owner = el.input!;
  const first = wrapper.querySelector('#editor-first')!;
  const baseline = ['textarea-error', 'textarea-hint'];
  if (!Reflect.has(owner, 'ariaDescribedByElements')) {
    expect(descriptions(owner)).to.deep.equal(baseline);
    return;
  }
  await waitUntil(() => owner.ariaDescribedByElements?.[0] === first, 'external guidance did not reach the textarea');
  expect(descriptions(owner)).to.deep.equal([first.id, ...baseline]);
  const replacement = document.createElement('span');
  replacement.id = first.id;
  replacement.textContent = 'Replacement guidance';
  first.replaceWith(replacement);
  await waitUntil(() => owner.ariaDescribedByElements?.[0] === replacement);
  replacement.remove();
  await waitUntil(() => descriptions(owner).join(' ') === baseline.join(' '));
  wrapper.prepend(replacement);
  await waitUntil(() => owner.ariaDescribedByElements?.[0] === replacement);
  const late = document.createElement('span');
  late.id = 'editor-late';
  wrapper.prepend(late);
  await waitUntil(() => descriptions(owner).join(' ') === [replacement.id, late.id, ...baseline].join(' '));
  el.hint = '';
  await el.updateComplete;
  expect(descriptions(owner)).to.deep.equal([replacement.id, late.id, 'textarea-error']);
  el.removeAttribute('aria-describedby');
  await waitUntil(() => descriptions(owner).join(' ') === 'textarea-error');
});

for (const adoptionPath of ['explicit-adopt', 'direct-append'] as const) {
  it(`${adoptionPath}: rebinds textarea descriptions after reconnect and adoption into a different root`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <span id="editor-realm-guidance">Original guidance</span>
      <lr-code-editor aria-describedby="editor-realm-guidance" hint="Local hint"></lr-code-editor>
    </div>`);
    const el = wrapper.querySelector('lr-code-editor')!;
    const owner = el.input!;
    const source = wrapper.querySelector('#editor-realm-guidance')!;
    if (!Reflect.has(owner, 'ariaDescribedByElements')) return;
    await waitUntil(() => owner.ariaDescribedByElements?.[0] === source);
    el.remove();
    wrapper.append(el);
    await waitUntil(() => owner.ariaDescribedByElements?.[0] === source);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const foreignDocument = frame.contentDocument!;
    const foreignSource = foreignDocument.createElement('span');
    foreignSource.id = source.id;
    foreignSource.textContent = 'Adopted guidance';
    foreignDocument.body.append(foreignSource);
    try {
      if (adoptionPath === 'explicit-adopt') {
        foreignDocument.body.append(foreignDocument.adoptNode(el));
      } else {
        foreignDocument.body.append(el);
      }
      await waitUntil(() => owner.ariaDescribedByElements?.[0] === foreignSource);
      foreignSource.remove();
      await waitUntil(() => descriptions(owner).join(' ') === 'textarea-hint');
      foreignDocument.body.append(foreignSource);
      await waitUntil(() => owner.ariaDescribedByElements?.[0] === foreignSource);
    } finally {
      wrapper.append(document.adoptNode(el));
      frame.remove();
    }
  });
}

it('resets local touched feedback while retaining required/custom constraints and restoring defaults', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-code-editor required></lr-code-editor><button type="button">Outside</button>
  </form>`);
  const el = form.querySelector('lr-code-editor')!;
  const outside = form.querySelector('button')!;
  el.focus();
  outside.focus();
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
  expect(el.matches(':state(user-invalid)')).to.equal(true);
  form.reset();
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
  expect(el.matches(':state(user-invalid)')).to.equal(false);
  expect(el.validity.valueMissing).to.equal(true);
  el.defaultValue = 'original';
  el.value = 'edited';
  el.setCustomValidity('Custom validation');
  el.focus();
  outside.focus();
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('original');
  expect(el.input!.value).to.equal('original');
  expect(el.validity.customError).to.equal(true);
  expect(el.validationMessage).to.equal('Custom validation');
  expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
});

for (const wrap of ['soft', 'hard'] as const) {
  for (const direction of ['ltr', 'rtl'] as const) {
    it(`wraps ${wrap} source within a ${direction} allocation with the frame owning the full scroll range`, async () => {
      const el = await fixture<LyraCodeEditor>(html`<lr-code-editor
        dir=${direction} wrap=${wrap} resize="none"
        style="inline-size: 250px; block-size: 160px"
        .value=${'lorem '.repeat(70)}></lr-code-editor>`);
      const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
      const native = el.input!;
      expect(frame.scrollWidth - frame.clientWidth, 'wrapped source must fit the allocated width').to.be.at.most(1);
      expect(frame.scrollHeight, 'wrapped lines must extend the frame vertically').to.be.greaterThan(frame.clientHeight);
      expect(native.scrollWidth - native.clientWidth, 'no competing native horizontal scroll').to.be.at.most(1);
      expect(native.scrollHeight - native.clientHeight, 'no competing native vertical scroll').to.be.at.most(1);
      el.scrollPosition({ top: frame.scrollHeight });
      expect(el.scrollPosition()?.top).to.equal(frame.scrollTop);
      expect(frame.scrollTop).to.be.greaterThan(0);
      native.scrollTop = native.scrollHeight;
      expect(native.scrollTop).to.equal(0);
      el.scrollPosition({ top: 0 });
      el.setSelectionRange(el.value.length, el.value.length);
      el.focus();
      await el.updateComplete;
      await waitUntil(() => frame.scrollTop > 0, 'the wrapped caret must scroll the outer frame');
    });
  }
}

for (const mode of ['default', 'token', 'property', 'attribute'] as const) {
  it(`measures literal tabs with ${mode} width and exposes all horizontal scrolling through the frame`, async () => {
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor resize="none"
      style="inline-size: 250px; block-size: 160px" .value=${'\t'.repeat(35) + 'end'}></lr-code-editor>`);
    if (mode === 'token') el.style.setProperty('--lr-code-editor-tab-size', '8');
    if (mode === 'property') el.tabSize = 8;
    if (mode === 'attribute') el.setAttribute('tab-size', '8');
    await el.updateComplete;
    const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
    const measure = el.shadowRoot!.querySelector<HTMLElement>('.editor-measure')!;
    const native = el.input!;
    expect(el.wrap).to.equal('off');
    expect(getComputedStyle(native).tabSize).to.equal(mode === 'default' ? '2' : '8');
    expect(getComputedStyle(measure).tabSize).to.equal(getComputedStyle(native).tabSize);
    expect(native.scrollWidth - native.clientWidth).to.be.at.most(1);
    el.scrollPosition({ left: frame.scrollWidth });
    expect(el.scrollPosition()?.left).to.equal(frame.scrollLeft);
    expect(frame.scrollLeft).to.be.greaterThan(0);
    native.scrollLeft = native.scrollWidth;
    expect(native.scrollLeft).to.equal(0);
  });
}

it('keeps logical gutter lines aligned after preceding source wraps and allocation changes', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor wrap="soft" resize="none"
    style="inline-size: 250px; block-size: 160px"
    .value=${'lorem '.repeat(30) + '\nsecond line'}></lr-code-editor>`);
  const measure = el.shadowRoot!.querySelector<HTMLElement>('.editor-measure')!;
  const line = () => el.shadowRoot!.querySelectorAll<HTMLElement>('.gutter-line')[1]!;
  const secondTop = (): number => {
    const text = [...measure.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes('second line'))!;
    const range = document.createRange();
    range.setStart(text, text.textContent!.indexOf('second line'));
    range.setEnd(text, text.textContent!.indexOf('second line') + 1);
    return range.getBoundingClientRect().top;
  };
  const aligned = (): boolean => {
    const range = document.createRange();
    range.selectNodeContents(line());
    return Math.abs(range.getBoundingClientRect().top - secondTop()) <= 2;
  };
  await waitUntil(aligned, 'the second gutter line did not follow wrapped source');
  el.style.inlineSize = '320px';
  await waitUntil(aligned, 'the gutter did not follow a new wrapping allocation');
  el.wrap = 'off';
  await el.updateComplete;
  await waitUntil(aligned, 'the gutter did not restore unwrapped line positions');
});

it('measures wrapped gutter rows for new text, not for a caret move', async () => {
  const text = Array.from({ length: 80 }, (_, index) => `line ${index} ${'word '.repeat(12)}`).join('\n');
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor wrap="soft" resize="none"
    style="inline-size: 250px; block-size: 160px" .value=${text}></lr-code-editor>`);
  const native = Range.prototype.getBoundingClientRect;
  let reads = 0;
  Range.prototype.getBoundingClientRect = function () {
    reads++;
    return native.call(this);
  };
  try {
    for (const caret of [10, 700, 1500]) {
      el.input!.setSelectionRange(caret, caret);
      el.input!.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
      await el.updateComplete;
    }
    expect(reads, 'three caret moves').to.be.below(10);
    el.value = `new\n${text}`;
    await el.updateComplete;
    expect(reads, 'new text').to.be.above(80);
  } finally {
    Range.prototype.getBoundingClientRect = native;
  }
});

it('keeps the final logical gutter line visible when scrolling a large wrapped source', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor wrap="soft" resize="none"
    style="inline-size: 250px; block-size: 160px"
    .value=${Array.from({ length: 260 }, (_, index) => index === 259
      ? 'line 260'
      : `line ${index + 1} ${'word '.repeat(12)}`).join('\n')}></lr-code-editor>`);
  const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
  el.scrollPosition({ top: frame.scrollHeight });
  await waitUntil(() => [...el.shadowRoot!.querySelectorAll('.gutter-line')].some((line) => line.textContent?.trim() === '260'));
  expect(el.shadowRoot!.querySelectorAll('.gutter-line').length).to.be.at.most(200);
  const last = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.gutter-line')].find((line) => line.textContent?.trim() === '260')!;
  expect(last.getBoundingClientRect().top).to.be.at.least(frame.getBoundingClientRect().top);
  expect(last.getBoundingClientRect().bottom).to.be.at.most(frame.getBoundingClientRect().bottom);
});


function unavailableActiveElement(root: ShadowRoot): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(root, 'activeElement');
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get() { throw new TypeError('Unavailable activeElement'); },
  });
  return () => {
    if (descriptor) Object.defineProperty(root, 'activeElement', descriptor);
    else Reflect.deleteProperty(root, 'activeElement');
  };
}

it('does not throw from the focus handler when the shadow-root activeElement getter is unavailable', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor></lr-code-editor>`);
  const restore = unavailableActiveElement(el.shadowRoot!);
  let errors = 0;
  const onError = (event: ErrorEvent): void => {
    if (event.message.includes('Unavailable activeElement')) {
      errors++;
      event.preventDefault();
    }
  };
  window.addEventListener('error', onError);
  try {
    el.input!.focus();
    await new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(resolve)));
  } finally {
    restore();
    window.removeEventListener('error', onError);
  }
  expect(errors, 'the queued focus callback must not throw').to.equal(0);
});

it('does not reacquire external descriptions from a queued update after disconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <span id="outside-guidance">First</span><span id="other-guidance">Second</span>
    <lr-code-editor aria-describedby="outside-guidance"></lr-code-editor>
  </div>`);
  const el = wrapper.querySelector('lr-code-editor') as LyraCodeEditor;
  const first = wrapper.querySelector('#outside-guidance')!;
  const second = wrapper.querySelector('#other-guidance')!;
  if (!('ariaDescribedByElements' in Element.prototype)) return;
  const describes = (source: Element) => el.input!.ariaDescribedByElements?.includes(source) ?? false;
  expect(describes(first)).to.equal(true);
  el.hint = 'Queued render';
  el.remove();
  await el.updateComplete;
  el.setAttribute('aria-describedby', 'other-guidance');
  await el.updateComplete;
  expect(describes(first) || describes(second)).to.equal(false);
  wrapper.append(el);
  await el.updateComplete;
  expect(describes(second)).to.equal(true);
  el.setAttribute('aria-describedby', 'outside-guidance');
  await waitUntil(() => describes(first) && !describes(second), 'the reconnected editor follows its description');
});


it('extends the wrapped gutter background and border through the final logical line', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor wrap="soft" resize="none"
    style="inline-size:250px;block-size:160px" .value=${'lorem '.repeat(30) + '\nsecond line'}></lr-code-editor>`);
  const gutter = el.shadowRoot!.querySelector<HTMLElement>('[part="gutter"]')!;
  const lastLine = el.shadowRoot!.querySelectorAll<HTMLElement>('.gutter-line')[1]!;
  await waitUntil(() => parseFloat(lastLine.style.insetBlockStart) > 100);
  expect(gutter.getBoundingClientRect().bottom).to.be.at.least(lastLine.getBoundingClientRect().bottom);
  el.wrap = 'off';
  await el.updateComplete;
  expect(gutter.getBoundingClientRect().height).to.be.at.least(
    el.shadowRoot!.querySelector<HTMLElement>('.editor-measure')!.getBoundingClientRect().height,
  );
});


it('keeps native text, measurement and gutter on the live monospace family token', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-theme-font-family-mono: monospace; font-weight: 700; font-style: italic">
    <lr-code-editor wrap="soft" resize="none" style="inline-size: 250px; block-size: 160px"
      .value=${'wrapped source '.repeat(20) + '\nsecond line'}></lr-code-editor>
  </div>`);
  const el = wrapper.querySelector<LyraCodeEditor>('lr-code-editor')!;
  await el.updateComplete;
  const measure = el.shadowRoot!.querySelector<HTMLElement>('.editor-measure')!;
  const gutter = el.shadowRoot!.querySelector<HTMLElement>('[part="gutter"]')!;
  const owners = [el.input!, measure, gutter];
  const expectFamily = (family: string): void => {
    for (const owner of owners) {
      const computed = getComputedStyle(owner);
      expect(computed.fontFamily).to.equal(family);
      expect(computed.fontWeight).to.equal('700');
      expect(computed.fontStyle).to.equal('italic');
    }
    expect(getComputedStyle(measure).fontSize).to.equal(getComputedStyle(el.input!).fontSize);
    expect(getComputedStyle(gutter).lineHeight).to.equal(getComputedStyle(el.input!).lineHeight);
  };
  expectFamily('monospace');
  const computedGutter = getComputedStyle(gutter);
  const digitWidth = el.shadowRoot!.querySelector<HTMLElement>('.gutter-measure')!.getBoundingClientRect().width;
  const gutterChrome = [computedGutter.paddingInlineStart, computedGutter.paddingInlineEnd,
    computedGutter.borderInlineStartWidth, computedGutter.borderInlineEndWidth]
    .reduce((width, value) => width + Number.parseFloat(value), 0);
  expect(gutter.getBoundingClientRect().width).to.be.closeTo(digitWidth + gutterChrome, 1);
  wrapper.setAttribute('data-lr-theme-scope', '');
  wrapper.style.setProperty('--lr-theme-font-family-mono', 'serif');
  expectFamily('serif');
  el.style.setProperty('--lr-font-mono', 'monospace');
  expectFamily('monospace');
  el.style.removeProperty('--lr-font-mono');
  expectFamily('serif');
  wrapper.style.removeProperty('--lr-theme-font-family-mono');
  for (const owner of owners) expect(getComputedStyle(owner).fontFamily).to.include('monospace');
  expect(el.input!.scrollHeight - el.input!.clientHeight).to.be.at.most(1);
  expect(el.input!.scrollWidth - el.input!.clientWidth).to.be.at.most(1);
});


for (const [wrap, resize] of [
  ['off', 'none'], ['off', 'vertical'], ['off', 'horizontal'], ['off', 'both'],
  ['soft', 'none'], ['hard', 'none'],
] as const) {
  it(`keeps ${wrap}/${resize} gutter chrome as tall as the text and viewport through live geometry changes`, async () => {
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor .wrap=${wrap} .resize=${resize}
      style="inline-size: 250px; block-size: 160px"
      .value=${Array.from({ length: 40 }, () => 'long source '.repeat(6)).join('\n')}></lr-code-editor>`);
    const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
    const measure = el.shadowRoot!.querySelector<HTMLElement>('.editor-measure')!;
    const aligned = (): boolean => {
      const gutter = el.shadowRoot!.querySelector<HTMLElement>('[part="gutter"]')!;
      return Math.abs(gutter.getBoundingClientRect().height - Math.max(measure.getBoundingClientRect().height, frame.clientHeight)) <= 1;
    };
    await waitUntil(aligned, 'the gutter must cover the long rendered source');
    expect(frame.scrollHeight - frame.clientHeight).to.be.greaterThan(0);
    expect(el.input!.scrollHeight - el.input!.clientHeight).to.be.at.most(1);
    expect(el.input!.scrollWidth - el.input!.clientWidth).to.be.at.most(1);
    el.style.setProperty('--lr-code-editor-font-size', '20px');
    el.style.setProperty('--lr-code-editor-line-height', '2');
    await waitUntil(aligned, 'the gutter must follow live font and line-height tokens');
    expect(el.input!.scrollHeight - el.input!.clientHeight).to.be.at.most(1);
    expect(el.input!.scrollWidth - el.input!.clientWidth).to.be.at.most(1);
    el.value = 'short';
    await el.updateComplete;
    await waitUntil(aligned, 'short content must retain a gutter through the viewport');
    el.withoutLineNumbers = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="gutter"]').length).to.equal(0);
    el.withoutLineNumbers = false;
    await el.updateComplete;
    await waitUntil(aligned, 're-enabled line numbers must use current text geometry');
    expect(el.input!.scrollHeight - el.input!.clientHeight).to.be.at.most(1);
    expect(el.input!.scrollWidth - el.input!.clientWidth).to.be.at.most(1);
  });
}


for (const [wrap, direction, dir = direction] of [['off', 'ltr'], ['off', 'rtl'], ['soft', 'ltr'], ['soft', 'rtl'], ['off', 'rtl', 'ltr']] as const) {
  it(`keeps ${wrap}/${direction}${dir === direction ? '' : ' (from CSS)'} end and start carets outside native scrollbars and the pinned gutter`, async () => {
    const value = Array.from({ length: 40 }, (_, index) => index === 39 ? 'last line' : 'long source '.repeat(12)).join('\n');
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor .wrap=${wrap} dir=${dir} resize="none"
      style="direction: ${direction}; inline-size: 250px; block-size: 160px" .value=${value}></lr-code-editor>`);
    const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
    const marker = el.shadowRoot!.querySelector<HTMLElement>('.editor-caret-measure')!;
    const visible = (): boolean => {
      const outer = frame.getBoundingClientRect();
      const range = document.createRange();
      let remaining = el.selectionStart ?? 0;
      const text = [...marker.parentElement!.childNodes].find((node) => {
        if (node.nodeType !== Node.TEXT_NODE) return false;
        const length = node.textContent?.length ?? 0;
        if (remaining < length) return true;
        remaining -= length;
        return false;
      })!;
      range.setStart(text, remaining);
      if (text.textContent?.[remaining] === '\n') range.setEnd(text, remaining + 1);
      else range.collapse(true);
      const caret = range.getBoundingClientRect();
      const gutter = el.shadowRoot!.querySelector<HTMLElement>('[part="gutter"]')?.getBoundingClientRect();
      const left = outer.left + frame.clientLeft;
      const top = outer.top + frame.clientTop;
      const textLeft = direction === 'ltr' && gutter ? gutter.right : left;
      const textRight = direction === 'rtl' && gutter ? gutter.left : left + frame.clientWidth;
      return caret.height > 0 && caret.left >= textLeft - 1 && caret.right <= textRight + 1
        && caret.top >= top - 1 && caret.bottom <= top + frame.clientHeight + 1;
    };
    for (const lineNumbers of [true, false]) {
      el.withoutLineNumbers = !lineNumbers;
      await el.updateComplete;
      for (const offset of [value.length, value.indexOf('\n'), 0]) {
        el.setSelectionRange(offset, offset);
        if (lineNumbers) el.focus();
        else el.input!.focus();
        await el.updateComplete;
        await waitUntil(visible, 'the caret must be inside the visible text viewport');
        expect(el.input!.scrollTop).to.equal(0);
        expect(el.input!.scrollLeft).to.equal(0);
      }
    }
    el.withoutLineNumbers = false;
    el.value = '';
    await el.updateComplete;
    el.setSelectionRange(0, 0);
    el.focus();
    await el.updateComplete;
    await waitUntil(visible, 'the empty editor caret must use its visible text sentinel');
    expect(el.selectionStart).to.equal(0);
  });
}

it('retints the gutter from its own tokens while it keeps following the frame fill by default', async () => {
  const el = await fixture<HTMLElement>(html`<lr-code-editor value="a" style="--lr-code-editor-fill: rgb(10, 20, 30)"></lr-code-editor>`);
  const gutter = el.shadowRoot!.querySelector<HTMLElement>('[part="gutter"]')!;
  expect(getComputedStyle(gutter).backgroundColor).to.equal('rgb(10, 20, 30)');
  el.style.setProperty('--lr-code-editor-gutter-bg', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-code-editor-gutter-color', 'rgb(4, 5, 6)');
  el.style.setProperty('--lr-code-editor-gutter-border-color', 'rgb(7, 8, 9)');
  const style = getComputedStyle(gutter);
  expect(style.backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(style.color).to.equal('rgb(4, 5, 6)');
  expect(style.borderInlineEndColor).to.equal('rgb(7, 8, 9)');
});

const keydown = (key: string, init: KeyboardEventInit = {}): KeyboardEvent =>
  new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

it('repaints the tab width when tabSize is pinned or released at an unchanged number', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor style="--lr-code-editor-tab-size: 8"></lr-code-editor>`);
  const tabSize = (): string => getComputedStyle(el.input!).tabSize;
  expect(tabSize()).to.equal('8');
  el.tabSize = 2;
  await el.updateComplete;
  expect(tabSize()).to.equal('2');
  el.setAttribute('tab-size', '2');
  await el.updateComplete;
  el.removeAttribute('tab-size');
  await el.updateComplete;
  expect(tabSize()).to.equal('8');
});

it('removes the value attribute instead of re-adding it empty', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor value="one"></lr-code-editor>`);
  el.removeAttribute('value');
  expect(el.hasAttribute('value')).to.equal(false);
  expect(el.defaultValue).to.equal('');
  expect(el.value).to.equal('');
});

it('leaves Alt/Ctrl/Meta Tab chords to the platform and only a bare Escape releases Tab', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor value="one"></lr-code-editor>`);
  const textarea = el.input!;
  await focusByKeyboard(textarea);
  textarea.setSelectionRange(0, 0);
  for (const chord of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
    const tab = keydown('Tab', chord);
    textarea.dispatchEvent(tab);
    expect(tab.defaultPrevented, JSON.stringify(chord)).to.equal(false);
  }
  expect(el.value).to.equal('one');
  textarea.dispatchEvent(keydown('Escape', { ctrlKey: true }));
  const tab = keydown('Tab');
  textarea.dispatchEvent(tab);
  expect(tab.defaultPrevented).to.equal(true);
  expect(el.value).to.equal('  one');
});

it('exposes aria-invalid from the first edit, in step with user-invalid, and never while barred', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor minlength="3"></lr-code-editor>`);
  const textarea = el.input!;
  textarea.value = 'a';
  textarea.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: 'a' }));
  await el.updateComplete;
  expect(el.matches(':state(user-invalid)')).to.equal(true);
  expect(textarea.getAttribute('aria-invalid')).to.equal('true');
  expect(el.hasAttribute('data-invalid')).to.equal(true);

  el.value = 'abc';
  el.setCustomValidity('Custom problem');
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid')).to.equal('true');
  for (const barred of ['disabled', 'readonly'] as const) {
    el[barred] = true;
    await el.updateComplete;
    expect(el.validity.customError, barred).to.equal(true);
    expect(textarea.getAttribute('aria-invalid'), barred).to.equal('false');
    expect(el.hasAttribute('data-invalid'), barred).to.equal(false);
    el[barred] = false;
    await el.updateComplete;
  }
  expect(textarea.getAttribute('aria-invalid')).to.equal('true');
});

it('keeps a usable editor width in shrink-to-fit allocations without outgrowing a narrow one', async () => {
  const wide = await fixture<HTMLElement>(html`<div style="display: grid; place-items: center; inline-size: 600px">
    <lr-code-editor></lr-code-editor>
  </div>`);
  const roomy = wide.querySelector('lr-code-editor')!;
  const frame = roomy.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
  expect(frame.getBoundingClientRect().width).to.be.greaterThan(200);
  const narrow = await fixture<HTMLElement>(html`<div style="display: grid; place-items: center; inline-size: 200px">
    <lr-code-editor></lr-code-editor>
  </div>`);
  expect(narrow.querySelector('lr-code-editor')!.getBoundingClientRect().width).to.be.at.most(200.5);
  expect(narrow.scrollWidth).to.be.at.most(narrow.clientWidth);
});

it('snapshots the fallback indent for lr-input and syncs the caret before listeners run', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor value="one"></lr-code-editor>`);
  const textarea = el.input!;
  textarea.setSelectionRange(3, 3);
  const typed: string[] = [];
  el.addEventListener('input', () => { el.value = 'rewritten'; }, { once: true });
  el.addEventListener('lr-input', (event) => typed.push((event as CustomEvent<{ value: string }>).detail.value));
  const tab = keydown('Tab');
  textarea.dispatchEvent(tab);
  expect(tab.defaultPrevented).to.equal(true);
  expect(typed).to.deep.equal(['one  ']);
  expect(textarea.selectionEnd).to.be.greaterThan(0);
  expect((el as unknown as { caretOffset: number }).caretOffset).to.equal(textarea.selectionEnd);
});

it('sanitizes cols and re-serializes a hard-wrapped submission in the same tick', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-code-editor name="code" wrap="hard" cols="20" value="aaa bbb ccc ddd"></lr-code-editor>
  </form>`);
  const el = form.querySelector('lr-code-editor')!;
  const native = document.createElement('form');
  native.innerHTML = '<textarea name="code" wrap="hard" cols="4"></textarea>';
  native.querySelector('textarea')!.value = 'aaa bbb ccc ddd';
  document.body.append(native);
  try {
    const wrapped = new FormData(native).get('code');
    expect(wrapped).to.not.equal('aaa bbb ccc ddd');
    el.cols = 4;
    expect(new FormData(form).get('code')).to.equal(wrapped);
  } finally {
    native.remove();
  }
  for (const authored of ['NaN', 'Infinity', '-5']) {
    el.setAttribute('cols', authored);
    await el.updateComplete;
    expect(el.input!.getAttribute('cols'), authored).to.equal(authored === '-5' ? '1' : '20');
  }
});

it('replaces the current selection when setRangeText() omits an endpoint', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor value="abcdef"></lr-code-editor>`);
  el.setSelectionRange(1, 3);
  el.setRangeText('X', 0);
  expect(el.value).to.equal('aXdef');
});

it('runs fitToContent once per user input edit without repeating it in updated()', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor resize="auto" value="line 1"></lr-code-editor>`);
  await el.updateComplete;
  const seam = el as unknown as { fitToContent(): void };
  const original = seam.fitToContent;
  let fits = 0;
  seam.fitToContent = function () {
    fits += 1;
    return original.call(this);
  };
  el.input!.value = 'line 1\nline 2';
  el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: '\nline 2' }));
  await el.updateComplete;
  expect(fits, 'updated() skips redundant fitToContent for the same user edit').to.equal(1);
});

it('keeps textarea aria-invalid and validity in step with readonly, minlength and maxlength changes', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor></lr-code-editor>`);
  const textarea = el.input!;
  textarea.value = 'abcd';
  textarea.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: 'abcd' }));
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid')).to.equal('false');

  el.minlength = 6;
  expect(el.validity.tooShort, 'tooShort is synchronous like a native minlength write').to.equal(true);
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid'), 'minlength').to.equal('true');
  el.minlength = undefined;
  expect(el.validity.valid).to.equal(true);
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid')).to.equal('false');

  el.maxlength = 2;
  expect(el.validity.tooLong, 'tooLong is synchronous like a native maxlength write').to.equal(true);
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid'), 'maxlength').to.equal('true');

  el.readonly = true;
  expect(el.hasAttribute('readonly')).to.equal(true);
  expect(el.validity.valid, 'readonly bars validation synchronously').to.equal(true);
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid'), 'readonly').to.equal('false');
  el.readonly = false;
  expect(el.validity.tooLong).to.equal(true);
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid'), 'readonly cleared').to.equal('true');
  el.maxlength = undefined;
  await el.updateComplete;
  expect(textarea.getAttribute('aria-invalid')).to.equal('false');
});

it('keeps the false autocorrect default on removal or null and parses spellcheck case-insensitively', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor autocorrect="on" spellcheck="TRUE"></lr-code-editor>`);
  expect(el.autocorrect).to.equal(true);
  expect(el.spellcheck).to.equal(true);
  expect(el.input!.spellcheck).to.equal(true);
  el.removeAttribute('autocorrect');
  await el.updateComplete;
  expect(el.autocorrect).to.equal(false);
  expect(el.input!.getAttribute('autocorrect')).to.equal('off');
  el.autocorrect = true;
  (el as unknown as { autocorrect: null }).autocorrect = null;
  await el.updateComplete;
  expect(el.autocorrect).to.equal(false);
  expect(el.input!.getAttribute('autocorrect')).to.equal('off');
  el.setAttribute('spellcheck', 'False');
  await el.updateComplete;
  expect(el.spellcheck).to.equal(false);
});

it('treats a nullish language as no language instead of throwing', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor syntax-highlighting language="json"></lr-code-editor>`);
  let failure: unknown;
  try {
    (el as unknown as { language: null }).language = null;
    await el.updateComplete;
    (el as unknown as { language: undefined }).language = undefined;
    await el.updateComplete;
  } catch (error) {
    failure = error;
  }
  expect(failure instanceof Error ? failure.message : failure).to.equal(undefined);
  expect(el.shadowRoot!.querySelector('.editor-highlight') === null).to.equal(true);
});

it('keeps textarea aria-invalid aligned with data-invalid when platform willValidate bars validation', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <datalist id="barring-list"></datalist>
    <lr-code-editor label="Code" required></lr-code-editor>
  </div>`);
  const list = wrapper.querySelector<HTMLDataListElement>('#barring-list')!;
  const el = wrapper.querySelector<LyraCodeEditor>('lr-code-editor')!;
  await el.updateComplete;
  el.reportValidity();
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);
  expect(el.input!.getAttribute('aria-invalid')).to.equal('true');

  list.append(el);
  el.requestUpdate();
  await el.updateComplete;
  expect(el.willValidate).to.equal(false);
  expect(el.hasAttribute('data-invalid')).to.equal(false);
  expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
});
