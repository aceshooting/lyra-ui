import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import type { HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import { loadProseMirror } from './prosemirror-loader.js';
import { RICH_TEXT_MAX_HTML_LENGTH } from './rich-text-sanitize.js';
import '../../lr-rich-text-editor.js';
import { LyraRichTextEditor, type LyraRichTextTableOperation } from './rich-text-editor.class.js';
import {
  createCheckedTaskInputRules,
  handleTaskCheckboxMouseDown,
  parseTableSpan,
  sanitizeRichTextHtmlExtended,
} from './rich-text-extensions.js';
import { createRichTextSchema } from './rich-text-schema.js';

const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control';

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

  it('commits a task checkbox toggle once when the editor starts unfocused', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor label="Checklist" task-list
        value='<ul data-type="task-list"><li data-checked="false"><p>Ship</p></li></ul>'></lr-rich-text-editor>
    `);
    expect(el.matches(':focus-within')).to.equal(false);
    const events: string[] = [];
    for (const type of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(type, () => events.push(type));
    content(el).querySelector('.lr-task-checkbox')!.dispatchEvent(
      new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(events).to.deep.equal(['input', 'lr-input']);
    el.blur();
    expect(el.value).to.include('data-checked="true"');
    expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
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

describe('rich-text-extensions sanitization, span parsing, task-list and table edges', () => {
  it('parses valid numeric and string table spans and defaults out-of-range or invalid values to 1', () => {
    expect(parseTableSpan(1)).to.equal(1);
    expect(parseTableSpan(2)).to.equal(2);
    expect(parseTableSpan(20)).to.equal(20);
    expect(parseTableSpan(0)).to.equal(1);
    expect(parseTableSpan(-3)).to.equal(1);
    expect(parseTableSpan(21)).to.equal(1);
    expect(parseTableSpan(2.5)).to.equal(1);
    expect(parseTableSpan(Number.NaN)).to.equal(1);
    expect(parseTableSpan(Number.POSITIVE_INFINITY)).to.equal(1);

    expect(parseTableSpan('1')).to.equal(1);
    expect(parseTableSpan(' 5 ')).to.equal(5);
    expect(parseTableSpan('20')).to.equal(20);
    expect(parseTableSpan('0')).to.equal(1);
    expect(parseTableSpan('21')).to.equal(1);
    expect(parseTableSpan('-2')).to.equal(1);
    expect(parseTableSpan('abc')).to.equal(1);
    expect(parseTableSpan('99999999999999999999999')).to.equal(1);
    expect(parseTableSpan(null)).to.equal(1);
    expect(parseTableSpan(undefined)).to.equal(1);
    expect(parseTableSpan({})).to.equal(1);
  });

  it('sanitizes links, images, task-list attributes, table spans, oversized input, and sanitizer errors in extended mode', async () => {
    const purify = (await loadDompurify())!;

    // Delegation when neither opt-in flag is enabled.
    const baseResult = sanitizeRichTextHtmlExtended(purify, '<p>plain</p>', {
      images: 'none',
      document,
    });
    expect(baseResult.degraded).to.equal(false);
    expect(baseResult.content.textContent).to.equal('plain');

    // Non-string input produces an empty fragment.
    const nonString = sanitizeRichTextHtmlExtended(purify, null as unknown as string, {
      images: 'none',
      document,
      taskList: true,
    });
    expect(nonString.content.childNodes.length).to.equal(0);

    // Oversized HTML degrades through the base sanitizer ceiling.
    const oversized = sanitizeRichTextHtmlExtended(
      purify,
      `<p>${'a'.repeat(RICH_TEXT_MAX_HTML_LENGTH + 10)}</p>`,
      { images: 'none', document, table: true },
    );
    expect(oversized.degraded).to.equal(true);

    // Sanitizer returning non-string throws TypeError.
    const brokenPurify = {
      sanitize: () => 42 as unknown as string,
    } as unknown as HtmlSanitizer;
    expect(() =>
      sanitizeRichTextHtmlExtended(brokenPurify, '<p>x</p>', {
        images: 'none',
        document,
        taskList: true,
      }),
    ).to.throw(TypeError);

    // Custom purify reporting removed entries exercises all countReportedRemovals branches.
    const divEl = document.createElement('div');
    const scriptEl = document.createElement('script');
    const classAttr = document.createAttribute('class');
    const onclickAttr = document.createAttribute('onclick');
    const fakePurify = {
      removed: [
        null,
        'ignored',
        { attribute: classAttr },
        { attribute: onclickAttr },
        { element: divEl },
        { element: scriptEl },
        {},
      ],
      sanitize: (htmlInput: string) => htmlInput,
    } as unknown as HtmlSanitizer;
    const counted = sanitizeRichTextHtmlExtended(
      fakePurify,
      '<p><a href="https://example.test/">ok</a><a>bare</a><a href="javascript:alert(1)">bad</a><a href="  https://example.test/p  ">pad</a><img src="https://example.test/x.png"><img src="http://example.test/bad.png"></p>',
      { images: 'none', linkSchemes: 'https', document, taskList: true },
    );
    // 1 onclick attr + 1 script el + 1 bad href + 2 images stripped under images='none' = 5.
    expect(counted.removed).to.equal(5);
    const anchors = [...counted.content.querySelectorAll('a')];
    expect(anchors[0]!.getAttribute('href')).to.equal('https://example.test/');
    expect(anchors[1]!.hasAttribute('href')).to.equal(false);
    expect(anchors[2]!.hasAttribute('href')).to.equal(false);
    expect(anchors[3]!.getAttribute('href')).to.equal('https://example.test/p');
    expect(counted.content.querySelectorAll('img').length).to.equal(0);

    // Non-array purify.removed returns 0 reported removals.
    const noArrayPurify = {
      removed: 'none',
      sanitize: (htmlInput: string) => htmlInput,
    } as unknown as HtmlSanitizer;
    const remoteImg = sanitizeRichTextHtmlExtended(
      noArrayPurify,
      '<p><img src="https://example.test/good.png"><img src="http://example.test/bad.png"></p>',
      { images: 'remote', document, table: true },
    );
    expect(remoteImg.removed).to.equal(1);
    const survivingImgs = [...remoteImg.content.querySelectorAll('img')];
    expect(survivingImgs.length).to.equal(1);
    expect(survivingImgs[0]!.getAttribute('src')).to.equal('https://example.test/good.png');

    // Task-list attribute scrubbing strips misplaced or invalid data-type / data-checked attributes.
    const taskScrubbed = sanitizeRichTextHtmlExtended(
      purify,
      '<p data-type="task-list" data-checked="true">p</p><ul data-type="other"><li data-checked="maybe">x</li></ul><ul data-type="task-list"><li data-checked="true"><p>ok</p></li></ul>',
      { images: 'none', document, taskList: true },
    );
    const pEl = taskScrubbed.content.querySelector('p')!;
    expect(pEl.hasAttribute('data-type')).to.equal(false);
    expect(pEl.hasAttribute('data-checked')).to.equal(false);
    const uls = [...taskScrubbed.content.querySelectorAll('ul')];
    expect(uls[0]!.hasAttribute('data-type')).to.equal(false);
    expect(uls[0]!.querySelector('li')!.hasAttribute('data-checked')).to.equal(false);
    expect(uls[1]!.getAttribute('data-type')).to.equal('task-list');

    // Table span scrubbing strips colspan/rowspan from non-cell elements and normalizes cell spans.
    const tableScrubbed = sanitizeRichTextHtmlExtended(
      purify,
      '<p colspan="2" rowspan="3">p</p><table><tbody><tr><th colspan="1" rowspan="0">A</th><td colspan=" 3 " rowspan="25">B</td></tr></tbody></table>',
      { images: 'none', document, table: true },
    );
    const nonCell = tableScrubbed.content.querySelector('p')!;
    expect(nonCell.hasAttribute('colspan')).to.equal(false);
    expect(nonCell.hasAttribute('rowspan')).to.equal(false);
    const th = tableScrubbed.content.querySelector('th')!;
    expect(th.hasAttribute('colspan')).to.equal(false);
    expect(th.hasAttribute('rowspan')).to.equal(false);
    const td = tableScrubbed.content.querySelector('td')!;
    expect(td.getAttribute('colspan')).to.equal('3');
    expect(td.hasAttribute('rowspan')).to.equal(false);
  });

  it('supports task-list conversions, Mod+Enter toggling, input-rule guards, checkbox click edges, and opting out', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor label="Tasks" task-list value="<p>Item</p>"></lr-rich-text-editor>
    `);
    el.focus();

    // Mod+Enter outside a task list does nothing.
    await sendKeys({ press: `${MOD}+Enter` });
    expect(el.value).to.equal('<p>Item</p>');

    // Wrap paragraph into task list, then toggle checked state with Mod+Enter both ways.
    expect(el.applyFormat('task-list')).to.equal(true);
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="false"><p>Item</p></li></ul>');
    await sendKeys({ press: `${MOD}+Enter` });
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="true"><p>Item</p></li></ul>');
    await sendKeys({ press: `${MOD}+Enter` });
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="false"><p>Item</p></li></ul>');

    // Applying task-list again lifts the task item back into a plain paragraph.
    expect(el.applyFormat('task-list')).to.equal(true);
    expect(el.value).to.equal('<p>Item</p>');

    // Convert bullet list -> task list -> bullet list -> ordered list -> task list -> ordered list
    // while trailing content follows the list, verifying focus stays inside the converted list.
    el.value = '<ul><li><p>Alpha</p></li><li><p>Beta</p></li></ul><p>After</p>';
    await el.updateComplete;
    el.focus();
    expect(el.applyFormat('task-list')).to.equal(true);
    expect(el.isFormatActive('task-list')).to.equal(true);
    expect(el.value).to.equal(
      '<ul data-type="task-list"><li data-checked="false"><p>Alpha</p></li><li data-checked="false"><p>Beta</p></li></ul><p>After</p>',
    );
    expect(el.applyFormat('bulleted-list')).to.equal(true);
    expect(el.isFormatActive('bulleted-list')).to.equal(true);
    expect(el.value).to.equal('<ul><li><p>Alpha</p></li><li><p>Beta</p></li></ul><p>After</p>');

    expect(el.applyFormat('numbered-list')).to.equal(true);
    expect(el.value).to.equal('<ol><li><p>Alpha</p></li><li><p>Beta</p></li></ol><p>After</p>');
    expect(el.applyFormat('task-list')).to.equal(true);
    expect(el.isFormatActive('task-list')).to.equal(true);
    expect(el.value).to.equal(
      '<ul data-type="task-list"><li data-checked="false"><p>Alpha</p></li><li data-checked="false"><p>Beta</p></li></ul><p>After</p>',
    );
    expect(el.applyFormat('numbered-list')).to.equal(true);
    expect(el.isFormatActive('numbered-list')).to.equal(true);
    expect(el.value).to.equal('<ol><li><p>Alpha</p></li><li><p>Beta</p></li></ol><p>After</p>');

    // Right-click and non-checkbox clicks do not toggle task checkboxes, while nested child inside checkbox does.
    el.value = '<ul data-type="task-list"><li data-checked="false"><p>Click target</p></li></ul>';
    await el.updateComplete;
    const checkbox = content(el).querySelector<HTMLElement>('.lr-task-checkbox')!;
    checkbox.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, cancelable: true }));
    expect(el.value).to.include('data-checked="false"');

    const pNode = content(el).querySelector('p')!;
    pNode.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    expect(el.value).to.include('data-checked="false"');

    const nestedGlyph = document.createElement('span');
    checkbox.append(nestedGlyph);
    nestedGlyph.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.value).to.include('data-checked="true"');

    // Input rule preserves trailing paragraph text when typing `[ ] ` at the start of an existing paragraph.
    el.value = '<p>trailing</p>';
    await el.updateComplete;
    el.focus();
    await sendKeys({ press: 'Home' });
    await sendKeys({ type: '[ ] ' });
    await el.updateComplete;
    expect(el.value).to.equal('<ul data-type="task-list"><li data-checked="false"><p>trailing</p></li></ul>');

    // Its links, formatting and line breaks stay as well.
    el.value = '<p>see <a href="https://x.test/">the <strong>plan</strong></a><br>b</p>';
    await el.updateComplete;
    const paragraph = el.value;
    expect(paragraph).to.contain('<a href="https://x.test/"').and.to.contain('<strong>plan</strong>').and.to.contain('<br>');
    el.focus();
    await sendKeys({ press: 'Home' });
    await sendKeys({ type: '[ ] ' });
    await el.updateComplete;
    expect(el.value).to.equal(`<ul data-type="task-list"><li data-checked="false">${paragraph}</li></ul>`);

    // Input rule does not convert inside a heading or an existing bullet/task list.
    el.value = '<h2></h2>';
    await el.updateComplete;
    el.focus();
    await sendKeys({ type: '[x] heading' });
    await el.updateComplete;
    expect(el.value).to.equal('<h2>[x] heading</h2>');

    el.value = '<ul><li><p></p></li></ul>';
    await el.updateComplete;
    el.focus();
    await sendKeys({ type: '[x] nested' });
    await el.updateComplete;
    expect(el.value).to.equal('<ul><li><p>[x] nested</p></li></ul>');

    // Turning taskList off re-canonicalizes existing task lists into standard bullet lists.
    el.value = '<ul data-type="task-list"><li data-checked="true"><p>Done</p></li></ul>';
    await el.updateComplete;
    el.taskList = false;
    await el.updateComplete;
    expect(el.value).to.equal('<ul><li><p>Done</p></li></ul>');
  });

  it('exercises direct handleTaskCheckboxMouseDown and createCheckedTaskInputRules fallback guards', async () => {
    const kit = (await loadProseMirror())!;
    const schema = createRichTextSchema(kit, {
      headingLevels: () => [2, 3],
      images: () => 'none',
      linkSchemes: () => null,
      linkTarget: () => '',
      linkRel: () => '',
      taskList: () => true,
      table: () => false,
    });
    const nodes = schema.nodes as Record<string, typeof schema.nodes[string]>;

    // Fallback path when kit.inputrules.InputRule is absent.
    const fallbackKit = {
      ...kit,
      inputrules: { ...kit.inputrules, InputRule: undefined },
    } as unknown as typeof kit;
    const fallbackPlugin = createCheckedTaskInputRules(fallbackKit, nodes);
    expect(typeof fallbackPlugin.spec).to.equal('object');

    // Direct handleTaskCheckboxMouseDown boundary cases: non-element target, detached marker,
    // posAtDOM throwing, and stray marker inside a plain paragraph (no task_item ancestor).
    const mount = await fixture<HTMLDivElement>(html`<div></div>`);
    const docNode = schema.nodes['doc']!.create(null, [
      schema.nodes['paragraph']!.create(null, schema.text('Plain')),
    ]);
    const view = new kit.view.EditorView(mount, {
      state: kit.state.EditorState.create({ doc: docNode }),
    });
    try {
      const textEvent = { button: 0, target: document.createTextNode('t'), preventDefault() {}, stopPropagation() {} } as unknown as MouseEvent;
      expect(handleTaskCheckboxMouseDown(view, textEvent, nodes, () => true, 'api')).to.equal(false);

      const detachedMarker = document.createElement('span');
      detachedMarker.className = 'lr-task-checkbox';
      const detachedEvent = { button: 0, target: detachedMarker, preventDefault() {}, stopPropagation() {} } as unknown as MouseEvent;
      expect(handleTaskCheckboxMouseDown(view, detachedEvent, nodes, () => true, 'api')).to.equal(false);

      // Marker inside view.dom whose posAtDOM maps to a plain paragraph (not a task_item).
      const strayMarker = document.createElement('span');
      strayMarker.className = 'lr-task-checkbox';
      view.dom.querySelector('p')!.append(strayMarker);
      let prevented = false;
      const strayEvent = {
        button: 0,
        target: strayMarker,
        preventDefault() { prevented = true; },
        stopPropagation() {},
      } as unknown as MouseEvent;
      expect(handleTaskCheckboxMouseDown(view, strayEvent, nodes, () => true, 'api')).to.equal(true);
      expect(prevented).to.equal(true);

      // Marker where posAtDOM throws is absorbed cleanly.
      const originalPosAtDOM = view.posAtDOM.bind(view);
      view.posAtDOM = (() => {
        throw new RangeError('posAtDOM failed');
      }) as typeof view.posAtDOM;
      try {
        expect(handleTaskCheckboxMouseDown(view, strayEvent, nodes, () => true, 'api')).to.equal(true);
      } finally {
        view.posAtDOM = originalPosAtDOM;
      }

      // Marker whose parentElement is null (view.dom itself carries the class).
      view.dom.classList.add('lr-task-checkbox');
      const rootProxy = {
        button: 0,
        target: {
          nodeType: 1,
          classList: { contains: () => true },
          parentElement: null,
        },
        preventDefault() {},
        stopPropagation() {},
      } as unknown as MouseEvent;
      const origContains = view.dom.contains.bind(view.dom);
      view.dom.contains = () => true;
      try {
        expect(handleTaskCheckboxMouseDown(view, rootProxy, nodes, () => true, 'api')).to.equal(true);
      } finally {
        view.dom.contains = origContains;
        view.dom.classList.remove('lr-task-checkbox');
      }
    } finally {
      view.destroy();
    }
  });

  it('covers table insertion clamping, all row/column/header operations, caps, ragged deletion, and Shift+Tab navigation', async () => {
    const el = await mounted(html`
      <lr-rich-text-editor label="Table" table value="<p>Outside</p>"></lr-rich-text-editor>
    `);
    el.focus();

    // Structural operations fail cleanly when outside a table.
    const ops: LyraRichTextTableOperation[] = [
      'add-row-before', 'add-row-after', 'delete-row', 'add-column-before',
      'add-column-after', 'delete-column', 'toggle-header-row', 'delete-table',
    ];
    for (const operation of ops) {
      expect(el.canApplyFormat('table', { operation }), operation).to.equal(false);
      expect(el.applyFormat('table', { operation }), operation).to.equal(false);
    }

    // Clamping rows/columns and headerRow: false, including caret placement inside the newly inserted
    // table when inserted at the start of a non-empty paragraph.
    expect(el.applyFormat('table', { rows: 0, columns: 99, headerRow: false })).to.equal(true);
    expect(el.isFormatActive('table')).to.equal(true);
    expect(content(el).querySelectorAll('tr').length).to.equal(1);
    expect(content(el).querySelectorAll('td').length).to.equal(12);
    expect(content(el).querySelectorAll('th').length).to.equal(0);

    // At 12 columns (MAX_TABLE_COLUMNS), add-column-after and add-column-before refuse.
    expect(el.canApplyFormat('table', { operation: 'add-column-after' })).to.equal(false);
    expect(el.applyFormat('table', { operation: 'add-column-before' })).to.equal(false);

    // Unknown table operation returns false.
    expect(el.applyFormat('table', { operation: 'unknown-op' as unknown as LyraRichTextTableOperation })).to.equal(false);

    // Toggle header row converts td -> th, then delete-row on a 1-row table deletes the whole table.
    expect(el.applyFormat('table', { operation: 'toggle-header-row' })).to.equal(true);
    expect(content(el).querySelectorAll('th').length).to.equal(12);
    expect(el.applyFormat('table', { operation: 'delete-row' })).to.equal(true);
    expect(content(el).querySelector('table') === null).to.equal(true);

    // Non-finite rows/columns fall back to 2x2 with header row.
    expect(el.applyFormat('table', { rows: Number.NaN, columns: Number.POSITIVE_INFINITY })).to.equal(true);
    expect(content(el).querySelectorAll('tr').length).to.equal(2);
    expect(content(el).querySelectorAll('th').length).to.equal(2);
    expect(content(el).querySelectorAll('td').length).to.equal(2);

    // add-row-before inserts a body row before the current row; add-column-before inserts th/td respectively
    // while keeping selection inside the table even with trailing content after the table.
    expect(el.applyFormat('table', { operation: 'add-row-before' })).to.equal(true);
    expect(el.isFormatActive('table')).to.equal(true);
    expect(content(el).querySelectorAll('tr').length).to.equal(3);
    expect(el.applyFormat('table', { operation: 'add-column-before' })).to.equal(true);
    expect(el.isFormatActive('table')).to.equal(true);
    expect(content(el).querySelectorAll('tr')[0]!.children.length).to.equal(3);
    expect(el.applyFormat('table', { operation: 'delete-column' })).to.equal(true);
    expect(el.isFormatActive('table')).to.equal(true);
    expect(content(el).querySelectorAll('tr')[0]!.children.length).to.equal(2);
    expect(el.applyFormat('table', { operation: 'delete-row' })).to.equal(true);
    expect(el.isFormatActive('table')).to.equal(true);
    expect(content(el).querySelectorAll('tr').length).to.equal(2);

    // Inserting a second table after an existing table places focus in the newly inserted table, not the first.
    el.value = '<table><tbody><tr><td>First</td></tr></tbody></table><p>After</p>';
    await el.updateComplete;
    el.focus();
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'ArrowDown' });
    expect(el.isFormatActive('table')).to.equal(false);
    expect(el.applyFormat('table', { rows: 1, columns: 2, headerRow: false })).to.equal(true);
    expect(el.isFormatActive('table')).to.equal(true);
    await sendKeys({ type: 'Second' });
    await el.updateComplete;
    const tables = [...content(el).querySelectorAll('table')];
    expect(tables.length).to.equal(2);
    expect(tables[0]!.textContent).to.equal('First');
    expect(tables[1]!.textContent).to.include('Second');

    // Tab moves forward to the next cell, Shift+Tab moves backward to the previous cell,
    // and Shift+Tab from the first cell leaves the table without trapping focus.
    el.value = '<table><tbody><tr><th>A</th><th>B</th></tr><tr><td>C</td><td>D</td></tr></tbody></table>';
    await el.updateComplete;
    el.focus();
    await nextFrame();
    await sendKeys({ press: 'Tab' });
    await sendKeys({ type: '2' });
    await sendKeys({ press: 'Shift+Tab' });
    await sendKeys({ type: '1' });
    await el.updateComplete;
    expect(el.value).to.include('<th><p>1A</p></th>');
    expect(el.value).to.include('<th><p>2B</p></th>');
    await sendKeys({ press: 'Shift+Tab' });
    expect(content(el).querySelectorAll('tr').length).to.equal(2);

    // delete-column on a 1-column table deletes the entire table.
    el.value = '<table><tbody><tr><td>Only</td></tr><tr><td>One</td></tr></tbody></table>';
    await el.updateComplete;
    el.focus();
    expect(el.applyFormat('table', { operation: 'delete-column' })).to.equal(true);
    expect(content(el).querySelector('table') === null).to.equal(true);

    // delete-column under a merged header shrinks the header and keeps its text.
    el.value = '<table><tbody><tr><th colspan="2">Span</th></tr><tr><td>Left</td><td>Right</td></tr></tbody></table>';
    await el.updateComplete;
    el.focus();
    await sendKeys({ press: 'Tab' });
    expect(el.applyFormat('table', { operation: 'delete-column' })).to.equal(true);
    expect(el.value).to.equal('<table><tbody><tr><th><p>Span</p></th></tr><tr><td><p>Right</p></td></tr></tbody></table>');

    // At 20 rows (MAX_TABLE_ROWS), add-row-after refuses.
    const twentyRows = Array.from({ length: 20 }, (_, i) => `<tr><td>R${i}</td></tr>`).join('');
    el.value = `<table><tbody>${twentyRows}</tbody></table>`;
    await el.updateComplete;
    el.focus();
    expect(el.canApplyFormat('table', { operation: 'add-row-after' })).to.equal(false);
    expect(el.applyFormat('table', { operation: 'add-row-before' })).to.equal(false);
  });

  it('covers LyraRichTextEditor validators, opted-in action filtering, toolbar states, link state bit, and disconnect value writes', async () => {
    // Intrinsic validators catalog matches required / length constraints.
    const validators = LyraRichTextEditor.validators;
    expect(validators.length).to.equal(1);
    const el = await mounted(html`
      <lr-rich-text-editor label="Notes" required actions="bold task-list table undo"></lr-rich-text-editor>
    `);
    expect(validators[0]!.checkValidity(el).isValid).to.equal(false);
    el.value = '<p>Valid</p>';
    await el.updateComplete;
    expect(validators[0]!.checkValidity(el).isValid).to.equal(true);

    // Explicit task-list / table in actions are filtered out until opted in; canApplyFormat reflects opt-in.
    expect(el.shadowRoot!.querySelector('[data-action="task-list"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-action="table"]') === null).to.equal(true);
    expect(el.canApplyFormat('task-list')).to.equal(false);
    expect(el.canApplyFormat('table')).to.equal(false);

    el.taskList = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-action="task-list"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-action="table"]') === null).to.equal(true);

    el.table = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-action="table"]') !== null).to.equal(true);

    // Clicking on the formatting container itself or a disabled button (undo) does nothing.
    const formattingGroup = el.shadowRoot!.querySelector<HTMLElement>('[part="formatting"]')!;
    formattingGroup.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const undoBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="undo"]')!;
    expect(undoBtn.disabled).to.equal(true);
    undoBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(el.value).to.equal('<p>Valid</p>');

    // Opening the link editor while selection is on an active link updates toolbar state key.
    const linkEl = await mounted(html`
      <lr-rich-text-editor label="Links" task-list table value='<p><a href="https://example.test/">link</a></p>'></lr-rich-text-editor>
    `);
    // Default actions with both task-list and table enabled injects both after numbered-list.
    const renderedActions = [...linkEl.shadowRoot!.querySelectorAll<HTMLElement>('[data-action]')].map((b) => b.dataset['action']);
    expect(renderedActions).to.include('task-list').and.to.include('table');

    linkEl.focus();
    linkEl.select();
    linkEl.applyFormat('link');
    await linkEl.updateComplete;
    expect(linkEl.shadowRoot!.querySelector('[part="link-remove"]') !== null).to.equal(true);
    linkEl.select();
    await linkEl.updateComplete;

    // All toolbar stops disabled still resolves a valid tab stop without throwing.
    const allDisabled = await mounted(html`
      <lr-rich-text-editor label="Disabled" disabled actions="bold">
        <button slot="toolbar-start" type="button" disabled>Start</button>
      </lr-rich-text-editor>
    `);
    expect(allDisabled.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="bold"]')!.disabled).to.equal(true);

    // Focusing, disconnecting, writing a value while engine is stopped, and reconnecting updates cleanly.
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const mobile = document.createElement('lr-rich-text-editor') as LyraRichTextEditor;
    mobile.value = '<p>initial</p>';
    container.append(mobile);
    expect(await mobile.editorReady).to.equal(true);
    mobile.focus();
    mobile.remove();
    mobile.value = '<p>changed<script>bad()</script></p>';
    container.append(mobile);
    expect(await mobile.editorReady).to.equal(true);
    expect(mobile.value).to.equal('<p>changed</p>');
  });
});
