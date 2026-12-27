import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-code-editor.js';
import type { CodeEditorDiagnostic, LyraCodeEditor } from './code-editor.class.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';

describe('lr-code-editor diagnostics, length validation, and live bindings', () => {
  afterEach(async () => {
    await setForcedColors('none');
  });

  it('renders gutter severity markers and an accessible diagnostic list wired to aria-describedby', async () => {
    const diagnostics: CodeEditorDiagnostic[] = [
      { line: 1, severity: 'warning', message: 'Unused import' },
      { line: 2, severity: 'info', message: 'Consider const' },
      { line: 2, severity: 'error', message: 'Unexpected token' },
    ];
    const el = await fixture<LyraCodeEditor>(html`
      <lr-code-editor
        label="Script"
        .value=${'import x from "y";\nlet a = ;\nreturn a;'}
        .diagnostics=${diagnostics}
      ></lr-code-editor>
    `);
    await el.updateComplete;

    const lines = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('.gutter-line'));
    expect(lines.map((line) => line.textContent?.trim())).to.deep.equal(['1', '2', '3']);
    expect(lines[0]!.getAttribute('data-diagnostic')).to.equal('warning');
    expect(lines[1]!.getAttribute('data-diagnostic')).to.equal('error');
    expect(lines[2]!.hasAttribute('data-diagnostic')).to.equal(false);

    const markers = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="diagnostic-marker"]'));
    expect(markers).to.have.lengthOf(2);
    expect(markers[0]!.getAttribute('part')).to.include('diagnostic-marker-warning');
    expect(markers[1]!.getAttribute('part')).to.include('diagnostic-marker-error');
    expect(markers[1]!.title).to.include('Unexpected token');

    const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(textarea.getAttribute('aria-describedby')).to.include('code-editor-diagnostics');

    const rows = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="diagnostic"]'));
    expect(rows).to.have.lengthOf(3);
    expect(rows[0]!.getAttribute('data-severity')).to.equal('warning');
    expect(rows[2]!.getAttribute('data-severity')).to.equal('error');
    expect(rows[2]!.textContent).to.include('Unexpected token');

    await expect(el).to.be.accessible();
  });

  it('keeps zero diagnostic chrome when diagnostics is empty and ignores malformed entries', async () => {
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor label="Code" value="a"></lr-code-editor>`);
    expect(el.shadowRoot!.querySelector('[part="diagnostics"]') === null).to.equal(true);

    el.diagnostics = [
      { line: 0, severity: 'error', message: 'Bad line' },
      { line: 1.5, severity: 'error', message: 'Fractional line' },
      { line: 1, severity: 'fatal' as 'error', message: 'Bad severity' },
      { line: 1, severity: 'error', message: '   ' },
      { line: 1, severity: 'info', message: 'Valid info' },
    ];
    await el.updateComplete;
    expect(el.diagnostics).to.have.lengthOf(1);
    expect(el.diagnostics[0]!.message).to.equal('Valid info');
  });

  it('says that the list ends after 50 diagnostics', async () => {
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor label="Source"></lr-code-editor>`);
    const entries = (count: number): CodeEditorDiagnostic[] =>
      Array.from({ length: count }, (_, index) => ({ line: index + 1, severity: 'warning', message: `Issue ${index}` }));
    const notice = () => el.shadowRoot!.querySelector('#code-editor-diagnostics > [part="diagnostics-limit"]:last-child')?.textContent ?? null;
    el.diagnostics = entries(50);
    await el.updateComplete;
    expect(notice()).to.equal(null);
    el.diagnostics = entries(51);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="diagnostic"]').length).to.equal(50);
    expect(notice()).to.equal('Only the first 50 validation issues are shown.');
    await expect(el).to.be.accessible();
    el.strings = { schemaViewerIssueLimit: 'Erste {count}' };
    await el.updateComplete;
    expect(notice()).to.equal('Erste 50');
  });

  it('survives hostile sparse and throwing diagnostics payloads safely', async () => {
    const el = await fixture<LyraCodeEditor>(html`<lr-code-editor label="Code" value="a"></lr-code-editor>`);
    const sparse = new Array<CodeEditorDiagnostic>(1e7);
    el.diagnostics = sparse;
    await el.updateComplete;
    expect(el.diagnostics).to.deep.equal([]);

    const { proxy, revoke } = Proxy.revocable<CodeEditorDiagnostic[]>([], {});
    revoke();
    el.diagnostics = proxy;
    await el.updateComplete;
    expect(el.diagnostics).to.deep.equal([]);
  });

  it('retains distinct forced-colors borders across diagnostic severities', async function () {
    if (!(await enterForcedColors())) this.skip();
    const el = await fixture<LyraCodeEditor>(html`
      <lr-code-editor
        label="Code"
        .value=${'a\nb\nc'}
        .diagnostics=${[
          { line: 1, severity: 'error', message: 'Err' },
          { line: 2, severity: 'warning', message: 'Warn' },
          { line: 3, severity: 'info', message: 'Info' },
        ]}
      ></lr-code-editor>
    `);
    await el.updateComplete;
    const rows = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="diagnostic"]'));
    expect(getComputedStyle(rows[0]!).borderInlineStartStyle).to.equal('solid');
    expect(getComputedStyle(rows[1]!).borderInlineStartStyle).to.equal('dashed');
    expect(getComputedStyle(rows[2]!).borderInlineStartStyle).to.equal('dotted');
  });

  it('reports specific localized messages for minlength and maxlength violations and normalizes reflected enums', async () => {
    const el = await fixture<LyraCodeEditor>(html`
      <lr-code-editor
        label="Code"
        minlength="5"
        maxlength="8"
        value="abc"
        size="huge"
        appearance="bogus"
        resize="invalid"
        label-display="nope"
        label-placement="nowhere"
      ></lr-code-editor>
    `);
    expect(el.size).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.resize).to.equal('both');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.validity.tooShort).to.equal(true);
    expect(el.validationMessage).to.equal('Minimum length: 5.');

    el.value = '123456789';
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.validationMessage).to.equal('Maximum length: 8.');
  });
});

it('drops diagnostics that are not plain records with a string message', async () => {
  const el = document.createElement('lr-code-editor') as HTMLElement & { diagnostics: unknown };
  el.diagnostics = [null, 'x', [], { line: 1, severity: 'error', message: 4 }, { line: 1, severity: 'error', message: 'kept' }];
  expect((el.diagnostics as readonly { message: string }[]).map((entry) => entry.message)).to.deep.equal(['kept']);
});

it('says the severity of every diagnostic', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor label="Code" value="a" .diagnostics=${[
    { line: 1, severity: 'error', message: 'one' },
    { line: 1, severity: 'warning', message: 'two' },
    { line: 1, severity: 'info', message: 'three' },
  ]}></lr-code-editor>`);
  const spoken = [...el.shadowRoot!.querySelectorAll('[part~="diagnostic"] > .sr-only')].map((node) => node.textContent);
  expect(spoken).to.deep.equal(['Error', 'Warning:', 'Note:']);
});
