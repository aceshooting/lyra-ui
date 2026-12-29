import { expect, fixture, html } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { LyraEditable } from './editable.class.js';
import type { LyraEditableCancelDetail, LyraEditableCommitDetail, LyraEditableValueDetail } from './editable.class.js';
import '../../lr-editable.js';

function dispatchInput(control: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  control.value = value;
  control.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: value }));
}

describe('<lr-editable>', () => {
  it('renders preview state by default with placeholder and custom states', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable placeholder="Click to name"></lr-editable>
    `);

    const preview = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!;
    const previewText = el.shadowRoot!.querySelector<HTMLElement>('[part="preview-text"]')!;

    expect(preview.localName).to.equal('button');
    expect(previewText.textContent).to.equal('Click to name');
    expect(previewText.hasAttribute('data-placeholder')).to.equal(true);
    expect(el.editing).to.equal(false);
    expect(el.matches(':state(blank)')).to.equal(true);
    expect(el.matches(':state(editing)')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="input"]') === null).to.equal(true);
    expect(LyraEditable.validators.length).to.equal(1);
  });

  for (const [part, key] of [['preview', 'Enter'], ['input', 'Enter'], ['input', 'Escape']] as const) {
    it(`keeps the ${part} active when the host cancels ${key}`, async () => {
      const el = await fixture<LyraEditable>(html`<lr-editable value="Initial"></lr-editable>`);
      const editing = part === 'input';
      if (editing) el.edit();
      await el.updateComplete;
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      if (editing) dispatchInput(target as HTMLInputElement, 'Draft');
      const events: string[] = [];
      for (const name of ['lr-edit-start', 'lr-submit', 'lr-cancel']) el.addEventListener(name, () => events.push(name));
      el.addEventListener('keydown', event => event.preventDefault(), true);
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect([el.editing, el.value, events]).to.deep.equal([editing, editing ? 'Draft' : 'Initial', []]);
    });
  }

  it('activates on click, selects text by default, edits live, and commits on Enter', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable label="Title" value="Initial"></lr-editable>
    `);
    const starts: LyraEditableValueDetail[] = [];
    const inputs: LyraEditableValueDetail[] = [];
    const changes: LyraEditableValueDetail[] = [];
    const submits: LyraEditableCommitDetail[] = [];
    let nativeInputs = 0;
    let nativeChanges = 0;

    el.addEventListener('lr-edit-start', (e) => starts.push(e.detail));
    el.addEventListener('lr-input', (e) => inputs.push(e.detail));
    el.addEventListener('lr-change', (e) => changes.push(e.detail));
    el.addEventListener('lr-submit', (e) => submits.push(e.detail));
    el.addEventListener('input', () => { nativeInputs += 1; });
    el.addEventListener('change', () => { nativeChanges += 1; });

    const preview = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!;
    preview.click();
    await el.updateComplete;

    expect(el.editing).to.equal(true);
    expect(el.hasAttribute('editing')).to.equal(true);
    expect(el.matches(':state(editing)')).to.equal(true);
    expect(starts).to.deep.equal([{ value: 'Initial' }]);
    expect(Object.isFrozen(starts[0])).to.equal(true);

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
    expect(input.selectionStart).to.equal(0);
    expect(input.selectionEnd).to.equal('Initial'.length);

    dispatchInput(input, 'Renamed');
    expect(el.value).to.equal('Renamed');
    expect(inputs).to.deep.equal([{ value: 'Renamed' }]);
    expect(nativeInputs).to.equal(1);

    // Internal native change is suppressed until commit.
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(nativeChanges).to.equal(0);

    // Modifier-held Enter does not submit single-line editor.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, composed: true }));
    expect(el.editing).to.equal(true);

    // Plain Enter commits and returns focus to preview.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.editing).to.equal(false);
    expect(el.value).to.equal('Renamed');
    expect(changes).to.deep.equal([{ value: 'Renamed' }]);
    expect(nativeChanges).to.equal(1);
    expect(submits).to.deep.equal([{ value: 'Renamed', previousValue: 'Initial' }]);
    expect(sinkTexts('polite')).to.include('Changes saved.');

    const nextPreview = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!;
    expect(el.shadowRoot!.activeElement === nextPreview).to.equal(true);
    expect(nextPreview.textContent).to.equal('Renamed');
  });

  it('places caret at end when without-select-on-focus is set and skips lr-change on unchanged submit', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable value="Hello" without-select-on-focus></lr-editable>
    `);
    let changeCount = 0;
    const submits: LyraEditableCommitDetail[] = [];
    el.addEventListener('lr-change', () => { changeCount += 1; });
    el.addEventListener('lr-submit', (e) => submits.push(e.detail));

    expect(el.withoutSelectOnFocus).to.equal(true);
    expect(el.selectOnFocus).to.equal(false);
    expect(el.edit()).to.equal(true);
    expect(el.edit()).to.equal(false);
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(input.selectionStart).to.equal(5);
    expect(input.selectionEnd).to.equal(5);

    el.select();
    expect(input.selectionStart).to.equal(0);
    expect(input.selectionEnd).to.equal(5);

    expect(el.submit()).to.equal(true);
    expect(el.submit()).to.equal(false);
    await el.updateComplete;

    expect(changeCount).to.equal(0);
    expect(submits).to.deep.equal([{ value: 'Hello', previousValue: 'Hello' }]);
  });

  it('cancels on Escape, restores prior value and pristine default tracking, and returns focus to preview', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable name="title" value="Original"></lr-editable>
    `);
    const cancels: LyraEditableCancelDetail[] = [];
    let changeCount = 0;
    el.addEventListener('lr-cancel', (e) => cancels.push(e.detail));
    el.addEventListener('lr-change', () => { changeCount += 1; });

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!.click();
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    dispatchInput(input, 'Discarded draft');
    expect(el.value).to.equal('Discarded draft');

    // IME composing Escape is ignored.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true }));
    expect(el.editing).to.equal(true);

    // Real Escape rolls back and restores focus to preview.
    let hostEscaped = false;
    document.body.addEventListener('keydown', () => { hostEscaped = true; }, { once: true });
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await el.updateComplete;

    expect(hostEscaped).to.equal(false);
    expect(el.editing).to.equal(false);
    expect(el.value).to.equal('Original');
    expect(changeCount).to.equal(0);
    expect(cancels).to.deep.equal([{ value: 'Original', draft: 'Discarded draft' }]);
    expect(sinkTexts('polite')).to.include('Editing cancelled.');

    const preview = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!;
    expect(el.shadowRoot!.activeElement === preview).to.equal(true);

    // Dirty flag was restored to pristine, so updating defaultValue still updates live value.
    el.defaultValue = 'Updated default';
    expect(el.value).to.equal('Updated default');
    expect(el.cancel()).to.equal(false);
  });

  it('supports activation-mode dblclick, focus, and keyboard triggers without focus re-entry loop', async () => {
    const dbl = await fixture<LyraEditable>(html`
      <lr-editable activation-mode="dblclick" value="Cell"></lr-editable>
    `);
    const dblPreview = dbl.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!;
    dblPreview.click();
    await dbl.updateComplete;
    expect(dbl.editing).to.equal(false);

    // Non-activation key and IME key on preview are ignored.
    dblPreview.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    dblPreview.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    expect(dbl.editing).to.equal(false);

    // Double-click enters edit mode.
    dblPreview.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await dbl.updateComplete;
    expect(dbl.editing).to.equal(true);
    dbl.cancel();
    await dbl.updateComplete;

    // Keyboard Enter, Space, and F2 all enter edit mode even under dblclick mode.
    for (const key of ['Enter', ' ', 'F2']) {
      const btn = dbl.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!;
      btn.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await dbl.updateComplete;
      expect(dbl.editing).to.equal(true);
      dbl.cancel();
      await dbl.updateComplete;
    }

    // Focus activation mode enters on focus and does NOT loop when Escape returns focus.
    const focusEl = await fixture<LyraEditable>(html`
      <lr-editable activation-mode="focus" value="Auto"></lr-editable>
    `);
    let focusEvents = 0;
    focusEl.addEventListener('focus', () => { focusEvents += 1; });

    focusEl.focus();
    await focusEl.updateComplete;
    expect(focusEl.editing).to.equal(true);
    expect(focusEvents).to.equal(1);

    const input = focusEl.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await focusEl.updateComplete;
    expect(focusEl.editing).to.equal(false);
    expect(focusEvents).to.equal(1);

    // Blurring away and focusing again enters edit mode again.
    focusEl.blur();
    focusEl.focus();
    await focusEl.updateComplete;
    expect(focusEl.editing).to.equal(true);
  });

  it('honors submit-mode both, enter, blur, and none', async () => {
    const outside = await fixture<HTMLButtonElement>(html`<button type="button">Outside</button>`);

    // submit-mode="both": blur commits without stealing focus back.
    const both = await fixture<LyraEditable>(html`<lr-editable value="One"></lr-editable>`);
    both.edit();
    await both.updateComplete;
    const bothInput = both.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    dispatchInput(bothInput, 'One updated');
    bothInput.dispatchEvent(new FocusEvent('blur', { relatedTarget: outside }));
    await both.updateComplete;
    expect(both.editing).to.equal(false);
    expect(both.value).to.equal('One updated');

    // submit-mode="enter": blur does not commit; Enter does.
    const enterOnly = await fixture<LyraEditable>(html`
      <lr-editable submit-mode="enter" value="Two"></lr-editable>
    `);
    let blurEvents = 0;
    enterOnly.addEventListener('blur', () => { blurEvents += 1; });
    enterOnly.edit();
    await enterOnly.updateComplete;
    const enterInput = enterOnly.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    dispatchInput(enterInput, 'Two draft');
    enterInput.dispatchEvent(new FocusEvent('blur', { relatedTarget: outside }));
    await enterOnly.updateComplete;
    expect(enterOnly.editing).to.equal(true);
    expect(blurEvents).to.equal(1);
    enterInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await enterOnly.updateComplete;
    expect(enterOnly.editing).to.equal(false);
    expect(enterOnly.value).to.equal('Two draft');

    // submit-mode="blur": Enter does not commit; blur does.
    const blurOnly = await fixture<LyraEditable>(html`
      <lr-editable submit-mode="blur" value="Three"></lr-editable>
    `);
    blurOnly.edit();
    await blurOnly.updateComplete;
    const blurInput = blurOnly.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    dispatchInput(blurInput, 'Three draft');
    blurInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await blurOnly.updateComplete;
    expect(blurOnly.editing).to.equal(true);
    blurInput.dispatchEvent(new FocusEvent('blur', { relatedTarget: outside }));
    await blurOnly.updateComplete;
    expect(blurOnly.editing).to.equal(false);
    expect(blurOnly.value).to.equal('Three draft');

    // submit-mode="none": neither Enter nor blur commits; explicit submit() does.
    const noneMode = await fixture<LyraEditable>(html`
      <lr-editable submit-mode="none" value="Four"></lr-editable>
    `);
    noneMode.edit();
    await noneMode.updateComplete;
    const noneInput = noneMode.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    dispatchInput(noneInput, 'Four draft');
    noneInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    noneInput.dispatchEvent(new FocusEvent('blur', { relatedTarget: outside }));
    await noneMode.updateComplete;
    expect(noneMode.editing).to.equal(true);
    noneMode.submit();
    await noneMode.updateComplete;
    expect(noneMode.editing).to.equal(false);
    expect(noneMode.value).to.equal('Four draft');
  });

  it('supports multiline textarea editing, rows clamping, wrap, and Ctrl/Cmd+Enter commit', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable
        multiline
        rows=""
        wrap="hard"
        spellcheck="false"
        autocapitalize="sentences"
        autocorrect="off"
        value="Line 1"
      ></lr-editable>
    `);

    expect(el.rows).to.equal(3);
    expect(el.wrap).to.equal('hard');
    expect(el.spellcheck).to.equal(false);
    expect(el.autocorrect).to.equal(false);

    el.rows = 999;
    el.wrap = 'invalid' as 'soft';
    expect(el.wrap).to.equal('soft');
    el.wrap = 'soft';
    el.autocorrect = 'on';
    expect(el.autocorrect).to.equal(true);

    el.edit();
    await el.updateComplete;

    const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
    expect(textarea.rows).to.equal(100);
    expect(textarea.getAttribute('wrap')).to.equal('soft');
    expect(textarea.getAttribute('spellcheck')).to.equal('false');
    expect(textarea.getAttribute('autocapitalize')).to.equal('sentences');
    expect(textarea.getAttribute('autocorrect')).to.equal('on');

    dispatchInput(textarea, 'Line 1\nLine 2');
    // Plain Enter does NOT commit in multiline mode.
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await el.updateComplete;
    expect(el.editing).to.equal(true);

    // Ctrl+Enter in submit-mode="none" does not commit.
    el.submitMode = 'none';
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(el.editing).to.equal(true);

    // Meta+Enter in submit-mode="both" commits.
    el.submitMode = 'both';
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    expect(el.value).to.equal('Line 1\nLine 2');
  });

  it('keeps native input synced via Lit live() when DOM value diverges from host state', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable editing value="Synced"></lr-editable>
    `);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(input.value).to.equal('Synced');

    // Mutate native DOM value directly without updating host, then trigger a re-render.
    input.value = 'Desynced';
    el.placeholder = 'Updated placeholder';
    await el.updateComplete;
    expect(input.value).to.equal('Synced');

    // Programmatic value write updates native input synchronously before render.
    el.value = 'Fresh';
    expect(input.value).to.equal('Fresh');

    // Declarative editing mode captured checkpoint so Escape restores initial value.
    el.cancel();
    await el.updateComplete;
    expect(el.value).to.equal('Synced');
  });

  it('renders with-controls buttons cleanly and prevents premature blur-submit on cancel click', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable value="Keep me" with-controls></lr-editable>
    `);

    const editBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!;
    expect(editBtn.getAttribute('aria-label')).to.equal('Edit');
    editBtn.click();
    await el.updateComplete;
    expect(el.editing).to.equal(true);

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const submitBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
    const cancelBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cancel-button"]')!;

    expect(submitBtn.getAttribute('aria-label')).to.equal('Confirm');
    expect(cancelBtn.getAttribute('aria-label')).to.equal('Cancel');

    dispatchInput(input, 'Oops');

    // Tabbing from input to cancel button keeps edit mode open (internal relatedTarget).
    input.dispatchEvent(new FocusEvent('blur', { relatedTarget: cancelBtn }));
    expect(el.editing).to.equal(true);

    // Mousedown on cancel button prevents premature blur.
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    cancelBtn.dispatchEvent(md);
    expect(md.defaultPrevented).to.equal(true);

    cancelBtn.click();
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    expect(el.value).to.equal('Keep me');

    // Now test submit button click.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!.click();
    await el.updateComplete;
    const input2 = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    dispatchInput(input2, 'Saved via button');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!.click();
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    expect(el.value).to.equal('Saved via button');
  });

  it('integrates with forms, validation, setCustomValidity, and formResetCallback preserving custom validity', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-editable
          name="project"
          label="Project"
          value="Alpha"
          hint="Short name"
          required
        ></lr-editable>
      </form>
    `);
    const el = form.querySelector<LyraEditable>('lr-editable')!;
    await el.updateComplete;

    expect(new FormData(form).get('project')).to.equal('Alpha');
    expect(el.checkValidity()).to.equal(true);

    // Clear value -> required violation.
    el.edit();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    dispatchInput(input, '');
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validationMessage).to.equal('This field is required.');

    let invalidFired = false;
    el.addEventListener('lr-invalid', (event) => {
      invalidFired = true;
      event.preventDefault();
    });
    expect(el.reportValidity()).to.equal(false);
    expect(invalidFired).to.equal(true);
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(true);
    expect(input.getAttribute('aria-invalid')).to.equal('true');

    // Set custom validity, then form.reset(): default value restores, edit exits, custom validity survives!
    el.setCustomValidity('Server rejected title');
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Server rejected title');

    form.reset();
    await el.updateComplete;

    expect(el.editing).to.equal(false);
    expect(el.value).to.equal('Alpha');
    expect(new FormData(form).get('project')).to.equal('Alpha');
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Server rejected title');
    expect(el.matches(':state(user-invalid)')).to.equal(false);

    el.resetValidity();
    expect(el.validity.valid).to.equal(true);
    expect(el.validationMessage).to.equal('');
  });

  it('enforces disabled, readonly, and same-task <fieldset disabled> via isLiveDisabled()', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset>
          <lr-editable name="title" label="Title" value="Initial" with-controls></lr-editable>
        </fieldset>
      </form>
    `);
    const fieldset = form.querySelector('fieldset')!;
    const el = form.querySelector<LyraEditable>('lr-editable')!;
    await el.updateComplete;

    // Same-task fieldset disable before formDisabledCallback runs!
    fieldset.disabled = true;
    el.click();
    el.focus();
    expect(el.edit()).to.equal(false);
    el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!.dispatchEvent(new MouseEvent('dblclick'));
    el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!.dispatchEvent(new FocusEvent('focus'));
    el.shadowRoot!.querySelector<HTMLElement>('[part="edit-button"]')!.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!.click();
    expect(el.editing).to.equal(false);

    // Re-enable fieldset, enter edit mode, then disable fieldset -> exits edit mode cleanly.
    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.edit()).to.equal(true);
    await el.updateComplete;
    expect(el.editing).to.equal(true);

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    fieldset.disabled = true;
    // Same-task input/keydown/focus/controls while fieldset just disabled.
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    input.dispatchEvent(new FocusEvent('focus'));
    el.shadowRoot!.querySelector<HTMLElement>('[part="submit-button"]')!.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part="cancel-button"]')!.click();
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    expect(el.effectiveDisabled).to.equal(true);

    // Readonly: barred from validation, still submits, refuses edit mode, hides edit button.
    const ro = await fixture<LyraEditable>(html`
      <form>
        <lr-editable name="ro" value="" readonly required with-controls></lr-editable>
      </form>
    `);
    const roEl = ro.querySelector<LyraEditable>('lr-editable')!;
    await roEl.updateComplete;
    expect(roEl.checkValidity()).to.equal(true);
    expect(roEl.edit()).to.equal(false);
    expect(roEl.shadowRoot!.querySelector('[part="edit-button"]') === null).to.equal(true);
    const roPreview = roEl.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
    expect(roPreview.getAttribute('role')).to.equal('textbox');
    expect(roPreview.getAttribute('aria-readonly')).to.equal('true');
    expect(roPreview.getAttribute('tabindex')).to.equal('0');

    // Setting editing=true declaratively on readonly/disabled immediately clears editing.
    roEl.editing = true;
    await roEl.updateComplete;
    expect(roEl.editing).to.equal(false);

    roEl.disabled = true;
    await roEl.updateComplete;
    expect(roPreview.getAttribute('tabindex')).to.equal('-1');
  });

  it('handles removeAttribute() safely on every string and enumerated attribute without throwing', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable
        name="field"
        value="Initial"
        placeholder="Placeholder"
        label="Label"
        hint="Hint"
        error-text="Error"
        aria-label="Explicit"
        autocapitalize="words"
        activation-mode="dblclick"
        submit-mode="enter"
        wrap="hard"
        rows="5"
      ></lr-editable>
    `);

    // Invalid closed-set attributes and property writes normalize and repair reflected attrs.
    el.setAttribute('activation-mode', 'unknown');
    el.setAttribute('submit-mode', 'unknown');
    await el.updateComplete;
    expect(el.activationMode).to.equal('click');
    expect(el.submitMode).to.equal('both');
    expect(el.getAttribute('activation-mode')).to.equal('click');
    expect(el.getAttribute('submit-mode')).to.equal('both');

    el.activationMode = 'click';
    el.submitMode = 'both';
    el.activationMode = 'invalid' as 'click';
    el.submitMode = 'invalid' as 'both';
    expect(el.activationMode).to.equal('click');
    expect(el.submitMode).to.equal('both');

    // Remove every string / numeric / enumerated attribute and ensure clean render in preview & edit modes.
    for (const attr of [
      'name',
      'value',
      'placeholder',
      'label',
      'hint',
      'error-text',
      'aria-label',
      'autocapitalize',
      'activation-mode',
      'submit-mode',
      'wrap',
      'rows',
    ]) {
      el.removeAttribute(attr);
    }
    await el.updateComplete;

    expect(el.activationMode).to.equal('click');
    expect(el.submitMode).to.equal('both');
    expect(el.rows).to.equal(3);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!.hidden).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!.hidden).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.hidden).to.equal(true);

    // Enter edit mode (both single-line and multiline) after all attributes were removed.
    el.edit();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!.getAttribute('aria-label')).to.equal('Text');

    el.multiline = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!.rows).to.equal(3);
    el.editing = false;
    await el.updateComplete;
    expect(el.editing).to.equal(false);
  });

  it('supports unregistered English defaults, .strings overrides, and registerLyraLocale()', async () => {
    expectLocaleFallback('x-editable-unregistered', [
      'fieldRequired',
      'inputLabel',
      'edit',
      'confirm',
      'cancel',
    ]);
    expectLocaleFallback('x-editable-fr', ['fieldRequired', 'inputLabel']);
    const el = await fixture<LyraEditable>(html`
      <lr-editable lang="x-editable-unregistered" with-controls value="Item" required></lr-editable>
    `);

    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="edit-button"]')!.getAttribute('aria-label')).to.equal('Edit');

    el.strings = {
      edit: 'Rename item',
      confirm: 'Apply rename',
      cancel: 'Discard rename',
      inputLabel: 'Custom editor',
      fieldRequired: 'Name cannot be blank.',
      editableSubmitted: 'Rename applied.',
      editableCancelled: 'Rename discarded.',
    } as Record<string, string>;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="edit-button"]')!.getAttribute('aria-label')).to.equal('Rename item');

    el.edit();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(input.getAttribute('aria-label')).to.equal('Custom editor');
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="submit-button"]')!.getAttribute('aria-label')).to.equal('Apply rename');
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="cancel-button"]')!.getAttribute('aria-label')).to.equal('Discard rename');

    dispatchInput(input, '');
    expect(el.validationMessage).to.equal('Name cannot be blank.');

    // Cancel announces custom override.
    el.cancel();
    await el.updateComplete;
    expect(sinkTexts('polite')).to.include('Rename discarded.');

    // Submit announces custom override.
    el.edit();
    await el.updateComplete;
    dispatchInput(el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!, 'Item 2');
    el.submit();
    await el.updateComplete;
    expect(sinkTexts('polite')).to.include('Rename applied.');

    // Registered locale reaches rendered copy when .strings override is cleared.
    registerLyraLocale('x-editable-fr', {
      edit: 'Modifier',
      confirm: 'Valider',
      cancel: 'Annuler',
    });
    el.strings = {};
    el.locale = 'x-editable-fr';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="edit-button"]')!.getAttribute('aria-label')).to.equal('Modifier');
  });

  it('handles preview focus/blur relaying, host click/focus before render, and label click', async () => {
    const host = document.createElement('lr-editable') as LyraEditable;
    host.value = 'Deferred';
    document.body.appendChild(host);
    // Calling focus() while connected before first render defers until rendered.
    host.focus();
    try {
      await host.updateComplete;
      const preview = host.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview"]')!;
      expect(host.shadowRoot!.activeElement === preview).to.equal(true);

      let blurCount = 0;
      let focusCount = 0;
      host.addEventListener('blur', () => { blurCount += 1; });
      host.addEventListener('focus', () => { focusCount += 1; });

      // Clicking internal label focuses preview; clicking edit-button via internal blur stays quiet.
      host.label = 'Field';
      host.withControls = true;
      await host.updateComplete;
      const editBtn = host.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!;
      preview.dispatchEvent(new FocusEvent('blur', { relatedTarget: editBtn }));
      expect(blurCount).to.equal(0);

      preview.dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
      expect(blurCount).to.equal(1);

      host.blur();
      host.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!.click();
      expect(focusCount).to.be.greaterThan(0);

      // Host click() forwards to active preview (entering edit mode) and then active editor.
      host.click();
      await host.updateComplete;
      expect(host.editing).to.equal(true);
      host.click();
      expect(host.editing).to.equal(true);

      // Enter key on submit button inside [part="base"] does not run editor Enter handler.
      const submitBtn = host.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
      submitBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(host.editing).to.equal(true);
    } finally {
      host.remove();
    }
  });

  it('covers edge branches for pre-render commit/cancel, post-exit disabled focus guard, readonly multiline, and blank strings override', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable value="Edge" with-controls></lr-editable>
    `);

    // Cancel before updateComplete exercises focusEditorAfterEnter guard (editing became false).
    el.edit();
    el.cancel();
    await el.updateComplete;
    expect(el.editing).to.equal(false);

    // Disable right after edit before updateComplete exercises focusEditorAfterEnter disabled guard.
    el.edit();
    el.disabled = true;
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    el.disabled = false;
    await el.updateComplete;

    // Submit via Escape then disable before updateComplete exercises focusPreviewAfterExit guard.
    el.edit();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    el.disabled = true;
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    el.disabled = false;
    await el.updateComplete;

    // Submit before render when editorEl is absent and strings override reaches live announcements.
    el.strings = { editableSubmitted: 'Saved custom.' };
    el.edit();
    el.value = 'Changed pre-render';
    expect(el.submit()).to.equal(true);
    expect(sinkTexts('polite')).to.include('Saved custom.');
    el.strings = {};

    // Commit when native DOM input.value changed without firing an input event (e.g. autofill).
    el.edit();
    await el.updateComplete;
    const autofillInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    autofillInput.value = 'Autofilled value';
    expect(el.submit()).to.equal(true);
    await el.updateComplete;
    expect(el.value).to.equal('Autofilled value');

    // Calling blur() when not focused falls back cleanly to activeControlEl without throwing.
    el.blur();

    // Readonly multiline + error-text covers readonly invalid presentation and aria-multiline="true".
    const roMulti = await fixture<LyraEditable>(html`
      <lr-editable readonly multiline error-text="Check value"></lr-editable>
    `);
    const roPreview = roMulti.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
    expect(roPreview.getAttribute('aria-multiline')).to.equal('true');
    expect(roPreview.getAttribute('aria-invalid')).to.equal('true');
    expect(roPreview.getAttribute('aria-label')).to.equal('Text');

    // Double-click in click mode is ignored.
    el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!.dispatchEvent(new MouseEvent('dblclick'));
    expect(el.editing).to.equal(false);
  });

  it('repairs focus across readonly, programmatic exit, and with-controls changes without looping', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable
        label="Title"
        value="Alpha"
        activation-mode="focus"
        with-controls
      ></lr-editable>
    `);
    el.edit();
    await el.updateComplete;
    const editor = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    editor.focus();
    expect(el.shadowRoot!.activeElement === editor).to.equal(true);

    // Flipping readonly while editing keeps focus on the readonly preview instead of document.body.
    el.readonly = true;
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('preview');

    // Programmatic editing = false keeps focus on preview without triggering activation-mode="focus" loop.
    el.readonly = false;
    await el.updateComplete;
    el.edit();
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!.focus();
    el.editing = false;
    await el.updateComplete;
    expect(el.editing).to.equal(false);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('preview');

    // Hiding controls while edit-button holds focus repairs focus to preview.
    const editBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!;
    editBtn.focus();
    expect(el.shadowRoot!.activeElement === editBtn).to.equal(true);
    el.withControls = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('preview');
  });

  it('supports canonical with-controls and without-select-on-focus without reflection leaks and keeps legacy aliases working', async () => {
    const SHOW_CONTROLS = { tag: 'lr-editable', kind: 'property', name: 'showControls' } as const;
    const SELECT_ON_FOCUS = { tag: 'lr-editable', kind: 'property', name: 'selectOnFocus' } as const;

    const cleanWarnings = await captureDeprecationWarnings([SHOW_CONTROLS, SELECT_ON_FOCUS], async () => {
      const el = await fixture<LyraEditable>(html`<lr-editable value="Hello" with-controls without-select-on-focus></lr-editable>`);
      expect([el.withControls, el.showControls, el.withoutSelectOnFocus, el.selectOnFocus]).to.deep.equal([true, true, true, false]);
      expect(el.hasAttribute('with-controls')).to.equal(true);
      expect(el.hasAttribute('show-controls')).to.equal(false);
      expect(el.hasAttribute('without-select-on-focus')).to.equal(true);
      expect(el.hasAttribute('select-on-focus')).to.equal(false);
      el.withControls = false;
      el.withoutSelectOnFocus = false;
      await el.updateComplete;
      expect([el.hasAttribute('show-controls'), el.hasAttribute('select-on-focus')]).to.deep.equal([false, false]);
    });
    expect(cleanWarnings).to.have.length(0);

    const aliasWarnings = await captureDeprecationWarnings([SHOW_CONTROLS, SELECT_ON_FOCUS], async () => {
      const el = await fixture<LyraEditable>(html`<lr-editable value="Hello" show-controls select-on-focus="false"></lr-editable>`);
      expect([el.withControls, el.withoutSelectOnFocus]).to.deep.equal([true, true]);
      expect(el.shadowRoot!.querySelector('[part="controls"]') !== null).to.equal(true);
      el.showControls = false;
      el.selectOnFocus = true;
      await el.updateComplete;
      expect([el.withControls, el.withoutSelectOnFocus]).to.deep.equal([false, false]);
    });
    expect(aliasWarnings.map((warning) => warning.key)).to.deep.equal([
      'lyra-deprecated:lr-editable:property:showControls',
      'lyra-deprecated:lr-editable:property:selectOnFocus',
    ]);
  });

  it('exposes required via aria-describedby at rest and supports label-display and label-placement', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable
        label="Heading"
        required
        label-display="hidden"
        label-placement="start"
      ></lr-editable>
    `);
    await el.updateComplete;

    expect(el.labelDisplay).to.equal('hidden');
    expect(el.getAttribute('label-display')).to.equal('hidden');
    expect(el.labelPlacement).to.equal('start');
    expect(el.getAttribute('label-placement')).to.equal('start');

    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
    const reqSpan = el.shadowRoot!.querySelector<HTMLElement>('#editable-required')!;
    expect(reqSpan !== null).to.equal(true);
    expect(preview.getAttribute('aria-describedby')).to.include('editable-required');
    expect(reqSpan.textContent?.trim()).to.equal(el.validationMessage);

    // Matching error-text deduplicates the hidden required sentence.
    el.errorText = el.validationMessage;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('#editable-required') === null).to.equal(true);

    // Unrelated error-text keeps the required sentence alongside the error.
    el.errorText = 'Already taken';
    await el.updateComplete;
    expect(preview.getAttribute('aria-describedby')).to.include('editable-required');
    expect(preview.getAttribute('aria-describedby')).to.include('editable-error');
  });

  it('applies dir="auto" to preview-text for values and slotted previews, omitting it for placeholders', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable dir="rtl" placeholder="أدخل عنواناً"></lr-editable>
    `);
    await el.updateComplete;
    const previewText = () => el.shadowRoot!.querySelector<HTMLElement>('[part="preview-text"]')!;

    expect(previewText().hasAttribute('data-placeholder')).to.equal(true);
    expect(previewText().hasAttribute('dir')).to.equal(false);

    el.value = 'Project Alpha (v2)!';
    await el.updateComplete;
    expect(previewText().hasAttribute('data-placeholder')).to.equal(false);
    expect(previewText().getAttribute('dir')).to.equal('auto');

    // Slotted custom preview also gets dir="auto" even when value is empty.
    const slotted = await fixture<LyraEditable>(html`
      <lr-editable dir="rtl" placeholder="أدخل عنواناً"><span slot="preview">README.md</span></lr-editable>
    `);
    await slotted.updateComplete;
    const slottedPreview = slotted.shadowRoot!.querySelector<HTMLElement>('[part="preview-text"]')!;
    expect(slottedPreview.hasAttribute('data-placeholder')).to.equal(false);
    expect(slottedPreview.getAttribute('dir')).to.equal('auto');
  });
});
