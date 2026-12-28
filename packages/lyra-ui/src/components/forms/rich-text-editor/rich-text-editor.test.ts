import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion, type ReducedMotionPreference } from '../../../../test/wtr-media.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { __setProseMirrorImporterForTesting, clearProseMirrorCache } from './prosemirror-loader.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import type { LyraRichTextEditor } from './rich-text-editor.class.js';
import '../../lr-rich-text-editor.js';

async function mounted(template: ReturnType<typeof html>): Promise<LyraRichTextEditor> {
  const el = await fixture<LyraRichTextEditor>(template);
  expect(await el.editorReady).to.equal(true);
  await el.updateComplete;
  return el;
}

const content = (el: LyraRichTextEditor): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
const toolButton = (el: LyraRichTextEditor, action: string): HTMLButtonElement | null =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="toolbar-button-${action}"]`);
const activeId = (el: LyraRichTextEditor): string =>
  (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['action'] ?? el.shadowRoot!.activeElement?.getAttribute('part') ?? '';

/** Longest computed transition duration of an element, in seconds. */
function longestTransition(element: Element): number {
  return Math.max(...getComputedStyle(element).transitionDuration.split(',').map((value) => {
    const amount = parseFloat(value);
    return value.trim().endsWith('ms') ? amount / 1000 : amount;
  }));
}

/** Sets the preference, then waits a frame: WebKit applies it on the next rendering update. */
async function preferMotion(preference: ReducedMotionPreference): Promise<void> {
  await setReducedMotion(preference);
  await nextFrame();
}

describe('<lr-rich-text-editor>', () => {
  it('mounts an accessible, labelled editor with the populated value and toolbar', async () => {
    const el = await mounted(html`<lr-rich-text-editor label="Notes" hint="Be kind"
      value="<h2>Title</h2><p>Hello <strong>world</strong> <a href='https://x.test/'>link</a></p><ul><li><p>one</p></li></ul>"></lr-rich-text-editor>`);
    const editable = content(el);
    expect(editable.getAttribute('contenteditable')).to.equal('true');
    expect(editable.getAttribute('role')).to.equal('textbox');
    expect(editable.getAttribute('aria-multiline')).to.equal('true');
    expect(editable.getAttribute('aria-labelledby')).to.equal('label');
    expect(editable.getAttribute('aria-required')).to.equal('false');
    expect(editable.getAttribute('aria-invalid')).to.equal('false');
    expect(editable.getAttribute('aria-readonly')).to.equal('false');
    expect(editable.querySelector('h2')?.getAttribute('dir')).to.equal('auto');
    expect(el.value).to.equal('<h2>Title</h2><p>Hello <strong>world</strong> <a href="https://x.test/">link</a></p><ul><li><p>one</p></li></ul>');
    expect(el.getText()).to.equal('Title\nHello world link\none');
    expect(toolButton(el, 'bold')?.getAttribute('aria-pressed')).to.equal('false');
    expect(toolButton(el, 'undo')?.hasAttribute('aria-pressed')).to.equal(false);
    expect(toolButton(el, 'strikethrough') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="toolbar"]')?.getAttribute('aria-label')).to.equal('Formatting toolbar');
    await expect(el).to.be.accessible();
  });

  it('serializes an empty document as an empty string and reports blank', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p></p>" placeholder="Write…"></lr-rich-text-editor>`);
    expect(el.value).to.equal('');
    expect(el.matches(':state(blank)')).to.equal(true);
    expect(content(el).getAttribute('data-placeholder')).to.equal('Write…');
    expect(content(el).getAttribute('aria-label')).to.equal('Write…');
    await expect(el).to.be.accessible();
  });

  it('falls back to the localized name and honours a strings override and host aria-label', async () => {
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    expect(content(el).getAttribute('aria-label')).to.equal('Rich text');
    el.strings = { richTextEditorLabel: 'Texte riche', richTextEditorToolbar: 'Barre', markdownEditorBold: 'Gras' };
    await el.updateComplete;
    expect(content(el).getAttribute('aria-label')).to.equal('Texte riche');
    expect(el.shadowRoot!.querySelector('[part="toolbar"]')?.getAttribute('aria-label')).to.equal('Barre');
    expect(toolButton(el, 'bold')?.getAttribute('aria-label')).to.equal('Gras');
    el.setAttribute('aria-label', 'Host name');
    el.label = 'Visible';
    await el.updateComplete;
    expect(content(el).getAttribute('aria-label')).to.equal('Host name');
  });

  it('canonicalizes programmatic writes silently and reports what it filtered', async () => {
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    const events: string[] = [];
    for (const type of ['input', 'change', 'lr-input', 'lr-change']) el.addEventListener(type, () => events.push(type));
    const filtered: unknown[] = [];
    el.addEventListener('lr-content-filtered', (event) => filtered.push((event as CustomEvent).detail));
    el.value = '<p onclick="alert(1)" style="color:red">a<script>alert(1)</script><img src=x onerror=alert(1)></p><h1>Top</h1>';
    expect(el.value).to.equal('<p>a</p><h2>Top</h2>');
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect(filtered).to.deep.equal([{ source: 'value', removed: 3 }]);
    expect(el.canApplyFormat('undo')).to.equal(false);
  });

  it('fires input while typing and change on blur', async () => {
    const el = await mounted(html`<lr-rich-text-editor></lr-rich-text-editor>`);
    const seen: string[] = [];
    el.addEventListener('input', (event) => seen.push(`input:${event instanceof InputEvent}`));
    el.addEventListener('lr-input', (event) => seen.push(`lr-input:${(event as CustomEvent<{ value: string }>).detail.value}`));
    el.addEventListener('change', () => seen.push('change'));
    el.addEventListener('lr-change', (event) => seen.push(`lr-change:${(event as CustomEvent<{ value: string }>).detail.value}`));
    el.focus();
    await sendKeys({ type: 'Hi' });
    await waitUntil(() => el.value === '<p>Hi</p>');
    expect(seen.filter((entry) => entry.startsWith('input:')).every((entry) => entry === 'input:true')).to.equal(true);
    expect(seen).to.include('lr-input:<p>Hi</p>');
    expect(seen).not.to.include('change');
    el.blur();
    await waitUntil(() => seen.includes('change'));
    expect(seen.slice(-2)).to.deep.equal(['change', 'lr-change:<p>Hi</p>']);
  });

  it('participates in forms: submission, required, length limits, reset and custom validity', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-rich-text-editor name="body" required minlength="3" value="<p>Draft</p>"></lr-rich-text-editor>
    </form>`);
    const el = form.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    await el.editorReady;
    expect(new FormData(form).get('body')).to.equal('<p>Draft</p>');
    expect(el.checkValidity()).to.equal(true);
    el.value = '<p>ab</p>';
    expect(el.validity.tooShort).to.equal(true);
    el.value = '';
    expect(el.validity.valueMissing).to.equal(true);
    expect(content(el).getAttribute('aria-required')).to.equal('true');
    el.setCustomValidity('Nope');
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('<p>Draft</p>');
    expect(content(el).textContent).to.equal('Draft');
    expect(el.validationMessage).to.equal('Nope');
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    el.setCustomValidity('');
    el.maxlength = 3;
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);

    const localized = await mounted(html`
      <lr-rich-text-editor
        .strings=${LYRA_DEFAULT_STRINGS}
        .locale=${'de-DE'}
        .minlength=${1200}
        .value=${'<p>Draft</p>'}
      ></lr-rich-text-editor>
    `);
    expect(localized.validity.tooShort).to.equal(true);
    expect(localized.validationMessage).to.include(new Intl.NumberFormat('de-DE').format(1200));
  });

  it('removes previously allowed links from the editor and form when link-schemes becomes empty', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-rich-text-editor name="body" value="<p><a href='https://x.test/'>Read</a></p>"></lr-rich-text-editor>
    </form>`);
    const el = form.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    expect(await el.editorReady).to.equal(true);
    expect(el.value).to.include('href=');
    el.linkSchemes = '';
    await el.updateComplete;
    expect(content(el).querySelectorAll('a').length).to.equal(0);
    expect(el.value).to.equal('<p>Read</p>');
    expect(new FormData(form).get('body')).to.equal(el.value);
  });

  it('applies the pending image policy even when text is inserted before the update', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-rich-text-editor name="body" images="remote"
        value="<p>Text<img src='https://x.test/a.png'></p>"></lr-rich-text-editor>
    </form>`);
    const el = form.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    expect(await el.editorReady).to.equal(true);
    expect(el.value).to.include('<img');
    el.images = 'none';
    expect(el.insertContent('New ')).to.equal(true);
    await el.updateComplete;
    expect(content(el).querySelectorAll('img').length).to.equal(0);
    expect(el.value).to.equal('<p>New Text</p>');
    expect(new FormData(form).get('body')).to.equal(el.value);
  });

  it('rechecks HTML inserted under a temporary policy when a filter listener restores the original one', async () => {
    const el = await mounted(html`<lr-rich-text-editor label="Notes"></lr-rich-text-editor>`);
    el.images = 'remote';
    el.addEventListener('lr-content-filtered', () => { el.images = 'none'; }, { once: true });
    expect(el.insertContent('<p>Text<img src="https://x.test/a.png" srcset="other"></p>', { as: 'html' })).to.equal(true);
    await el.updateComplete;
    expect(el.images).to.equal('none');
    expect(el.value).to.equal('<p>Text</p>');
  });

  it('starts fresh after replacing a document with a full selection and undo history', async () => {
    const el = await mounted(html`<lr-rich-text-editor label="Notes"></lr-rich-text-editor>`);
    expect(el.insertContent('First')).to.equal(true);
    el.select();
    expect(el.applyFormat('bold')).to.equal(true);
    el.select();
    expect(el.isFormatActive('bold')).to.equal(true);
    expect(el.canApplyFormat('undo')).to.equal(true);
    el.value = '<p>Next</p>';
    expect(el.canApplyFormat('undo')).to.equal(false);
    el.select();
    expect(el.isFormatActive('bold')).to.equal(false);
    expect(el.getText()).to.equal('Next');
  });

  it('counts an image toward required when remote images are allowed', async () => {
    const el = await mounted(html`<lr-rich-text-editor required images="remote"
      value="<p><img src='https://x.test/a.png' alt='A'></p>"></lr-rich-text-editor>`);
    expect(el.value).to.equal('<p><img src="https://x.test/a.png" alt="A"></p>');
    expect(content(el).querySelector('img[src]')?.getAttribute('referrerpolicy')).to.equal('no-referrer');
    expect(el.validity.valueMissing).to.equal(false);
    el.images = 'none';
    await el.updateComplete;
    expect(el.value).to.equal('');
  });

  it('keeps a read-only value focusable, submitted and barred from validation, without a toolbar', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-rich-text-editor name="body" readonly required label="Notes" value="<p>Fixed</p>"></lr-rich-text-editor>
    </form>`);
    const el = form.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    await el.editorReady;
    await el.updateComplete;
    const editable = content(el);
    expect(editable.getAttribute('contenteditable')).to.equal('false');
    expect(editable.getAttribute('tabindex')).to.equal('0');
    expect(editable.getAttribute('aria-readonly')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null).to.equal(true);
    expect(el.matches(':state(readonly)')).to.equal(true);
    expect(el.willValidate).to.equal(false);
    expect(new FormData(form).get('body')).to.equal('<p>Fixed</p>');
    expect(el.applyFormat('bold')).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('disables the content and every toolbar control inside a disabled fieldset', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset disabled>
      <lr-rich-text-editor label="Notes" value="<p>x</p>"></lr-rich-text-editor>
    </fieldset>`);
    const el = fieldset.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    await el.editorReady;
    await el.updateComplete;
    expect(content(el).getAttribute('contenteditable')).to.equal('false');
    expect(content(el).hasAttribute('tabindex')).to.equal(false);
    expect(content(el).getAttribute('aria-disabled')).to.equal('true');
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="toolbar-button"]')];
    expect(buttons.length).to.be.greaterThan(0);
    expect(buttons.every((button) => button.disabled)).to.equal(true);
    fieldset.disabled = false;
    await el.updateComplete;
    expect(content(el).getAttribute('contenteditable')).to.equal('true');
  });

  it('restores declared defaults when attributes are removed', async () => {
    const el = await mounted(html`<lr-rich-text-editor actions="bold" heading-levels="1" rows="2" resize="none"
      images="remote" without-input-rules></lr-rich-text-editor>`);
    expect(el.withoutInputRules).to.equal(true);
    expect(el.inputRules).to.equal(false);
    for (const name of ['actions', 'heading-levels', 'rows', 'resize', 'images', 'without-input-rules']) el.removeAttribute(name);
    await el.updateComplete;
    expect(el.actions).to.equal('heading bold italic underline link quote bulleted-list numbered-list code clear-formatting undo redo');
    expect(el.headingLevels).to.equal('2 3');
    expect(el.rows).to.equal(6);
    expect(el.resize).to.equal('auto');
    expect(el.images).to.equal('none');
    expect(el.withoutInputRules).to.equal(false);
    expect(el.inputRules).to.equal(true);
  });

  it('supports canonical without-input-rules without reflection leaks and keeps deprecated input-rules working', async () => {
    const INPUT_RULES = { tag: 'lr-rich-text-editor', kind: 'property', name: 'inputRules' } as const;
    const cleanWarnings = await captureDeprecationWarnings([INPUT_RULES], async () => {
      const el = await mounted(html`<lr-rich-text-editor without-input-rules></lr-rich-text-editor>`);
      expect([el.withoutInputRules, el.inputRules]).to.deep.equal([true, false]);
      expect(el.hasAttribute('without-input-rules')).to.equal(true);
      expect(el.hasAttribute('input-rules')).to.equal(false);
      el.withoutInputRules = false;
      await el.updateComplete;
      expect([el.withoutInputRules, el.inputRules, el.hasAttribute('input-rules')]).to.deep.equal([false, true, false]);
    });
    expect(cleanWarnings).to.have.length(0);

    const aliasWarnings = await captureDeprecationWarnings([INPUT_RULES], async () => {
      const el = await mounted(html`<lr-rich-text-editor input-rules="false"></lr-rich-text-editor>`);
      expect([el.withoutInputRules, el.inputRules]).to.deep.equal([true, false]);
      el.inputRules = true;
      await el.updateComplete;
      expect([el.withoutInputRules, el.inputRules]).to.deep.equal([false, true]);
    });
    expect(aliasWarnings.length).to.be.greaterThan(0);
  });

  it('moves through the toolbar with arrow keys, mirrored under RTL, skipping disabled buttons', async () => {
    const el = await mounted(html`<lr-rich-text-editor dir="rtl" actions="bold italic undo code"></lr-rich-text-editor>`);
    await focusByKeyboard(toolButton(el, 'bold')!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(activeId(el)).to.equal('italic');
    await sendKeys({ press: 'ArrowLeft' });
    expect(activeId(el)).to.equal('code');
    await sendKeys({ press: 'Home' });
    expect(activeId(el)).to.equal('bold');
    const stops = [...el.shadowRoot!.querySelectorAll('[data-tool]')].filter((button) => button.getAttribute('tabindex') === '0');
    expect(stops.length).to.equal(1);
  });

  it('moves focus to the toolbar with Alt+F10 and Tab leaves the content outside lists', async () => {
    const el = await mounted(html`<lr-rich-text-editor value="<p>a</p>"></lr-rich-text-editor>`);
    el.focus();
    await sendKeys({ press: 'Alt+F10' });
    expect(activeId(el)).to.equal('heading');
    el.focus();
    await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).not.to.equal('content');
    expect(el.value).to.equal('<p>a</p>');
  });

  it('fails closed when the engine peers are missing', async () => {
    expectDevWarning('lyra-prosemirror-unavailable');
    __setProseMirrorImporterForTesting(() => Promise.reject(new Error('missing peer')));
    clearProseMirrorCache();
    try {
      const errors: unknown[] = [];
      const form = await fixture<HTMLFormElement>(html`<form><lr-rich-text-editor name="body" label="Notes"
        value="<p>Keep <script>x</script></p>" @lr-editor-error=${(event: CustomEvent) => errors.push(event.detail)}></lr-rich-text-editor></form>`);
      const el = form.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
      expect(await el.editorReady).to.equal(false);
      await el.updateComplete;
      expect(el.matches(':state(unavailable)')).to.equal(true);
      expect(errors.length).to.equal(1);
      const fallback = el.shadowRoot!.querySelector<HTMLElement>('[part="fallback"]')!;
      expect(fallback.querySelector('*') === null).to.equal(true);
      expect(fallback.textContent).to.equal('Keep x');
      expect(el.shadowRoot!.querySelector('[part="content"], [contenteditable], [role="alert"], [role="status"], [aria-live]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="fallback-notice"]')?.textContent).to.equal('The editor could not load. The content is shown as plain text.');
      await waitUntil(() => sinkTexts('assertive').includes('The editor could not load. The content is shown as plain text.'));
      expect(new FormData(form).get('body')).to.equal('<p>Keep <script>x</script></p>');
      expect(el.applyFormat('bold')).to.equal(false);
      await expect(el).to.be.accessible();
    } finally {
      __setProseMirrorImporterForTesting(undefined);
      clearProseMirrorCache();
    }
  });

  it('loads again after a failed load when it reconnects', async () => {
    expectDevWarning('lyra-prosemirror-unavailable');
    __setProseMirrorImporterForTesting(() => Promise.reject(new Error('offline')));
    clearProseMirrorCache();
    let el: LyraRichTextEditor;
    try {
      el = await fixture<LyraRichTextEditor>(html`<lr-rich-text-editor label="Notes" value="<p>Back</p>"></lr-rich-text-editor>`);
      expect(await el.editorReady).to.equal(false);
    } finally {
      __setProseMirrorImporterForTesting(undefined);
      clearProseMirrorCache();
    }
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    expect(await el.editorReady).to.equal(true);
    await el.updateComplete;
    expect(el.matches(':state(unavailable)')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="content"]') !== null).to.equal(true);
  });

  it('fails closed when the sanitizer peer is missing, keeps validity, and a later editor recovers', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('missing peer')));
    clearDompurifyCache();
    try {
      const errors: unknown[] = [];
      const form = await fixture<HTMLFormElement>(html`<form><lr-rich-text-editor name="body" label="Notes" required minlength="10"
        value="<p>Short</p>" @lr-editor-error=${(event: CustomEvent) => errors.push(event.detail)}></lr-rich-text-editor></form>`);
      const el = form.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
      expect(await el.editorReady).to.equal(false);
      await el.updateComplete;
      expect(el.matches(':state(unavailable)')).to.equal(true);
      expect(el.matches(':state(loading)')).to.equal(false);
      expect(errors.length).to.equal(1);
      expect(el.shadowRoot!.querySelector('[contenteditable], [part="toolbar"]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="fallback"]')?.textContent).to.equal('Short');
      expect(el.getText()).to.equal('Short');
      expect(el.validity.tooShort).to.equal(true);
      expect(el.insertContent('more')).to.equal(false);
      expect(new FormData(form).get('body')).to.equal('<p>Short</p>');
    } finally {
      __setDompurifyImporterForTesting(undefined);
      clearDompurifyCache();
    }
    const recovered = await mounted(html`<lr-rich-text-editor value="<p>Back</p>"></lr-rich-text-editor>`);
    expect(recovered.matches(':state(unavailable)')).to.equal(false);
    expect(recovered.value).to.equal('<p>Back</p>');
  });

  it('eases the frame, toolbar and link editor by default and stops every transition under reduced motion', async () => {
    await preferMotion('no-preference');
    try {
      const el = await mounted(html`<lr-rich-text-editor label="Notes" value="<p>Hello</p>"></lr-rich-text-editor>`);
      el.focus();
      el.select();
      el.applyFormat('link');
      await waitUntil(() => el.shadowRoot!.querySelector('[part="link-apply"]') !== null, 'link editor open');
      const moving = ['[part="base"]', '[part~="toolbar-button-bold"]', '[part="link-apply"]']
        .map((selector) => el.shadowRoot!.querySelector<HTMLElement>(selector)!);
      for (const element of moving) expect(longestTransition(element)).to.be.greaterThan(0.05);
      await preferMotion('reduce');
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      await waitUntil(() => moving.every((element) => longestTransition(element) < 0.01), 'transitions stop');
      await preferMotion('no-preference');
      await waitUntil(() => moving.every((element) => longestTransition(element) > 0.05), 'transitions return');
    } finally {
      await preferMotion('no-preference');
    }
  });

  it('wraps the toolbar within 320px without overflowing', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
      <lr-rich-text-editor actions="heading bold italic underline strikethrough code link quote bulleted-list numbered-list code-block horizontal-rule clear-formatting undo redo"></lr-rich-text-editor>
    </div>`);
    const el = wrapper.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    await el.editorReady;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    expect(el.getBoundingClientRect().width).to.be.at.most(320.5);
  });
});

