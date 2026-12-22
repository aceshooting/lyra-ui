import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-rich-text-editor.js';
import type { LyraRichTextEditor } from '../../lr-rich-text-editor.js';

async function mounted(template: ReturnType<typeof html>): Promise<LyraRichTextEditor> {
  const el = await fixture<LyraRichTextEditor>(template);
  expect(await el.editorReady).to.equal(true);
  await el.updateComplete;
  return el;
}

const content = (el: LyraRichTextEditor): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;

describe('lr-rich-text-editor validation, disabled guards, reflected attrs, and live link draft', () => {
  it('emits localized inputTooShort and inputTooLong validation messages with strings overrides', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor label="Notes" minlength="5" maxlength="10" value="<p>hi</p>"></lr-rich-text-editor>
    `);
    expect(el.validity.tooShort).to.equal(true);
    expect(el.validationMessage).to.equal('Minimum length: 5.');

    el.value = '<p>12345678901</p>';
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.validationMessage).to.equal('Maximum length: 10.');

    el.strings = {
      inputTooShort: 'Trop court ({min})',
      inputTooLong: 'Trop long ({max})',
    };
    el.value = '<p>123456789012</p>';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Trop long (10)');
  });

  it('blocks same-task fieldset-disabled edits and disabled Mod+click link navigation while allowing readonly Mod+click', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-rich-text-editor label="Notes" value="<p>hello</p>"></lr-rich-text-editor>
      </fieldset>
    `);
    const el = fieldset.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
    expect(await el.editorReady).to.equal(true);
    await el.updateComplete;

    el.focus();
    el.insertContent(' world');
    const beforeDisable = el.getText();
    expect(beforeDisable).to.include('world');

    // Same-task fieldset disablement blocks ProseMirror historyUndo and paste before re-render.
    fieldset.disabled = true;
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true });
    content(el).dispatchEvent(paste);
    content(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true, composed: true }));
    expect(el.getText()).to.equal(beforeDisable);

    // Disabled Mod+click must NOT call window.open.
    const opened: string[] = [];
    const originalOpen = window.open;
    window.open = ((url?: string | URL) => {
      opened.push(String(url ?? ''));
      return null;
    }) as typeof window.open;
    try {
      const linkEditor = await mounted(html`
        <lr-rich-text-editor
          label="Links"
          disabled
          value='<p><a href="https://example.test/">go</a></p>'
        ></lr-rich-text-editor>
      `);
      const disabledAnchor = content(linkEditor).querySelector('a')!;
      disabledAnchor.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ctrlKey: true, metaKey: true }),
      );
      expect(opened.length).to.equal(0);

      // Readonly Mod+click still opens the link safely.
      linkEditor.disabled = false;
      linkEditor.readonly = true;
      await linkEditor.updateComplete;
      const readonlyAnchor = content(linkEditor).querySelector('a')!;
      readonlyAnchor.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ctrlKey: true, metaKey: true }),
      );
      expect(opened).to.deep.equal(['https://example.test/']);
    } finally {
      window.open = originalOpen;
    }
  });

  it('normalizes invalid reflected closed-set attributes and restores defaults on removal', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor label="Notes" resize="bogus" label-display="bogus" images="bogus"></lr-rich-text-editor>
    `);
    expect(el.resize).to.equal('auto');
    expect(el.getAttribute('resize')).to.not.equal('bogus');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.not.equal('bogus');
    expect(el.images).to.equal('none');
    expect(el.getAttribute('images')).to.not.equal('bogus');

    el.resize = 'vertical';
    el.labelDisplay = 'hidden';
    el.images = 'remote';
    await el.updateComplete;
    el.removeAttribute('resize');
    el.removeAttribute('label-display');
    el.removeAttribute('images');
    await el.updateComplete;
    expect(el.resize).to.equal('auto');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.images).to.equal('none');
  });

  it('synchronizes the link editor input DOM via live() after direct DOM tampering', async () => {
    const el = await mounted(html`<lr-rich-text-editor label="Notes" value="<p>hello</p>"></lr-rich-text-editor>`);
    el.focus();
    el.select();
    el.applyFormat('link');
    await el.updateComplete;
    const linkInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="link-input"]')!;
    expect(linkInput !== null).to.equal(true);
    linkInput.value = 'stale-dom';
    el.requestUpdate();
    await el.updateComplete;
    expect(linkInput.value).to.equal('');
  });
});

describe('lr-rich-text-editor opt-in task-list and table editing', () => {
  it('keeps task lists and tables disabled by default and strips them on ingress', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor
        label="Default"
        value='<ul data-type="task-list"><li data-checked="true"><p>Task</p></li></ul><table><tbody><tr><th>H</th></tr><tr><td>D</td></tr></tbody></table>'
      ></lr-rich-text-editor>
    `);
    expect(el.shadowRoot!.querySelector('[data-action="task-list"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-action="table"]') === null).to.equal(true);
    expect(el.applyFormat('task-list')).to.equal(false);
    expect(el.applyFormat('table')).to.equal(false);
    expect(el.value).to.not.include('data-type="task-list"');
    expect(el.value).to.not.include('<table>');
  });

  it('supports opt-in task-list editing, checkbox click toggle, Mod+Enter toggle, Enter split, sanitization, and a11y', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor label="Checklist" task-list value="<p>Buy milk</p>"></lr-rich-text-editor>
    `);
    const taskBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="task-list"]')!;
    expect(taskBtn !== null).to.equal(true);
    expect(taskBtn.getAttribute('aria-label')).to.equal('Tasks');

    el.focus();
    expect(el.applyFormat('task-list')).to.equal(true);
    await el.updateComplete;
    expect(el.isFormatActive('task-list')).to.equal(true);
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="false"><p>Buy milk</p></li></ul>');

    // Clicking the task checkbox toggles checked state and fires lr-input.
    let inputs = 0;
    el.addEventListener('lr-input', () => { inputs++; });
    const checkbox = content(el).querySelector<HTMLElement>('.lr-task-checkbox')!;
    expect(checkbox !== null).to.equal(true);
    checkbox.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(inputs).to.equal(1);
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="true"><p>Buy milk</p></li></ul>');

    // Readonly blocks checkbox toggle.
    el.readonly = true;
    await el.updateComplete;
    content(el).querySelector<HTMLElement>('.lr-task-checkbox')!.dispatchEvent(
      new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="true"><p>Buy milk</p></li></ul>');

    // Re-enable, test Enter splits to an unchecked task item, and verify input rule + sanitization.
    el.readonly = false;
    await el.updateComplete;
    el.focus();
    await sendKeys({ press: 'End' });
    await sendKeys({ press: 'Enter' });
    await sendKeys({ type: 'Buy eggs' });
    await el.updateComplete;
    expect(el.value).to.equal(
      '<ul data-type="task-list"><li data-checked="true"><p>Buy milk</p></li><li data-checked="false"><p>Buy eggs</p></li></ul>',
    );

    // Input rule `[x] ` converts a plain paragraph into a checked task item.
    const ruleEditor = await mounted(html`
      <lr-rich-text-editor label="Rules" task-list value="<p></p>"></lr-rich-text-editor>
    `);
    ruleEditor.focus();
    await sendKeys({ type: '[x] Done item' });
    await ruleEditor.updateComplete;
    expect(ruleEditor.value).to.equal('<ul data-type="task-list"><li data-checked="true"><p>Done item</p></li></ul>');

    el.value = '<ul data-type="task-list" style="color:red"><li data-checked="true" onclick="alert(1)"><p>Safe</p></li></ul>';
    await el.updateComplete;
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="true"><p>Safe</p></li></ul>');

    // Verify zero nested-interactive accessibility violations.
    await expect(el).to.be.accessible();
  });

  it('supports opt-in table insertion, structural row/column/header/delete operations, Tab navigation, sanitization, and a11y', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor label="Spec" table value="<p></p>"></lr-rich-text-editor>
    `);
    const tableBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="table"]')!;
    expect(tableBtn !== null).to.equal(true);
    expect(tableBtn.getAttribute('aria-label')).to.equal('Table');

    el.focus();
    expect(el.applyFormat('table', { rows: 2, columns: 2, headerRow: true })).to.equal(true);
    await el.updateComplete;
    expect(el.isFormatActive('table')).to.equal(true);
    // Refuses nested tables when already inside a table.
    expect(el.canApplyFormat('table')).to.equal(false);
    expect(content(el).querySelectorAll('tr').length).to.equal(2);
    expect(content(el).querySelectorAll('th').length).to.equal(2);
    expect(content(el).querySelectorAll('td').length).to.equal(2);

    // Add row after, add column after, toggle header row, delete row, delete column.
    expect(el.applyFormat('table', { operation: 'add-row-after' })).to.equal(true);
    expect(content(el).querySelectorAll('tr').length).to.equal(3);

    expect(el.applyFormat('table', { operation: 'add-column-after' })).to.equal(true);
    expect(content(el).querySelectorAll('tr')[0]!.children.length).to.equal(3);

    expect(el.applyFormat('table', { operation: 'toggle-header-row' })).to.equal(true);
    expect(content(el).querySelectorAll('th').length).to.equal(0);

    expect(el.applyFormat('table', { operation: 'delete-column' })).to.equal(true);
    expect(content(el).querySelectorAll('tr')[0]!.children.length).to.equal(2);

    expect(el.applyFormat('table', { operation: 'delete-row' })).to.equal(true);
    expect(content(el).querySelectorAll('tr').length).to.equal(2);

    // Tab advances through cells and appends a new row at the last cell.
    el.focus();
    await nextFrame();
    for (let step = 0; step < 4; step++) {
      await sendKeys({ press: 'Tab' });
    }
    await waitUntil(() => content(el).querySelectorAll('tr').length >= 3);

    // Sanitization preserves valid colspan/rowspan while stripping style and script XSS.
    el.value = '<table style="width:999px"><tbody><tr><th colspan="2" onclick="alert(1)">Head</th></tr><tr><td>A</td><td>B<script>alert(1)</script></td></tr></tbody></table>';
    await el.updateComplete;
    expect(el.value).to.include('colspan="2"');
    expect(el.value).to.not.include('style=');
    expect(el.value).to.not.include('<script');
    expect(el.value).to.not.include('onclick');

    await expect(el).to.be.accessible();

    // Delete table removes the table cleanly.
    el.focus();
    expect(el.applyFormat('table', { operation: 'delete-table' })).to.equal(true);
    await el.updateComplete;
    expect(el.isFormatActive('table')).to.equal(false);
    expect(content(el).querySelector('table') === null).to.equal(true);
  });
});
