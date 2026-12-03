import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';

function logicalPadding(element: HTMLElement): string[] {
  const style = getComputedStyle(element);
  return [style.paddingBlockStart, style.paddingBlockEnd, style.paddingInlineStart, style.paddingInlineEnd];
}

for (const direction of ['ltr', 'rtl'] as const) {
  it(`keeps asymmetric text, caret measurement, and gutter padding aligned in a ${direction} host`, async () => {
    const editor = await fixture<LyraCodeEditor>(html`
      <lr-code-editor
        dir=${direction}
        resize="none"
        wrap="soft"
        style="inline-size: 15rem"
        .value=${'const source = "A long line of code that wraps to the next row";\n'.repeat(30)}
      ></lr-code-editor>
    `);
    const root = editor.shadowRoot!;
    const input = editor.input!;
    const measure = root.querySelector<HTMLElement>('.editor-measure')!;
    const caret = root.querySelector<HTMLElement>('.editor-caret-measure')!;
    const gutter = root.querySelector<HTMLElement>('[part="gutter"]')!;
    const gutterWindow = root.querySelector<HTMLElement>('.gutter-window')!;
    editor.style.setProperty('--lr-code-editor-padding', '9px');
    expect(logicalPadding(input)).to.deep.equal(['9px', '9px', '9px', '9px']);
    expect(logicalPadding(measure)).to.deep.equal(logicalPadding(input));

    editor.style.setProperty('--lr-code-editor-padding-block-start', '12px');
    editor.style.setProperty('--lr-code-editor-padding-block-end', '17px');
    editor.style.setProperty('--lr-code-editor-padding-inline-start', '20px');
    editor.style.setProperty('--lr-code-editor-padding-inline-end', '6px');
    expect(logicalPadding(input)).to.deep.equal(['12px', '17px', '20px', '6px']);
    expect(logicalPadding(measure)).to.deep.equal(logicalPadding(input));
    expect(getComputedStyle(input).direction).to.equal('ltr');
    expect(getComputedStyle(measure).direction).to.equal('ltr');
    expect(getComputedStyle(gutter).direction).to.equal(direction);
    expect(logicalPadding(gutter).slice(0, 2)).to.deep.equal(['12px', '17px']);
    expect(logicalPadding(gutter).slice(2)).to.deep.equal(['4px', '4px']);

    const textBox = input.getBoundingClientRect();
    const gutterBox = gutter.getBoundingClientRect();
    expect(direction === 'ltr' ? gutterBox.right : gutterBox.left)
      .to.be.closeTo(direction === 'ltr' ? textBox.left : textBox.right, 1);
    expect(caret.getBoundingClientRect().left - textBox.left).to.be.closeTo(20, 1);
    expect(gutterWindow.getBoundingClientRect().top - measure.getBoundingClientRect().top)
      .to.be.closeTo(12, 1);

    editor.scrollPosition({ top: 100 });
    await editor.updateComplete;
    expect(editor.scrollPosition()?.top ?? 0).to.be.greaterThan(0);
    expect(gutterWindow.getBoundingClientRect().top - measure.getBoundingClientRect().top)
      .to.be.closeTo(12, 1);

    editor.style.removeProperty('--lr-code-editor-padding-inline-end');
    expect(logicalPadding(input)).to.deep.equal(['12px', '17px', '20px', '9px']);
    expect(logicalPadding(measure)).to.deep.equal(logicalPadding(input));
  });
}

it('keeps the gutter the height of the text track after a block padding change', async () => {
  const editor = await fixture<LyraCodeEditor>(html`
    <lr-code-editor resize="none" .value=${'one line\n'.repeat(30)}></lr-code-editor>
  `);
  const root = editor.shadowRoot!;
  const gutter = root.querySelector<HTMLElement>('[part="gutter"]')!;
  const measure = root.querySelector<HTMLElement>('.editor-measure')!;
  const height = (element: HTMLElement) => element.getBoundingClientRect().height;
  const before = height(measure);
  editor.style.setProperty('--lr-code-editor-padding-block-end', '31px');
  expect(height(measure)).to.be.greaterThan(before);
  await waitUntil(
    () => Math.abs(height(gutter) - height(measure)) < 1,
    'Gutter did not follow the padded text track',
  );
});

it('refits auto-resizing input when the block padding changes without line numbers', async () => {
  const editor = await fixture<LyraCodeEditor>(html`
    <lr-code-editor resize="auto" without-line-numbers .value=${'one line\n'.repeat(12)}></lr-code-editor>
  `);
  const input = editor.input!;
  const before = input.getBoundingClientRect().height;
  editor.style.setProperty('--lr-code-editor-padding-block-start', '27px');
  await waitUntil(
    () => input.getBoundingClientRect().height > before,
    'Auto-resizing input did not include its changed padding',
  );
});

for (const wrap of ['off', 'soft'] as const) {
  it(`starts the ${wrap} gutter window at the scrolled text origin after large block-start padding`, async () => {
    const editor = await fixture<LyraCodeEditor>(html`
      <lr-code-editor
        resize="none"
        wrap=${wrap}
        style="--lr-code-editor-padding-block-start: 700px"
        .value=${'line\n'.repeat(300)}
      ></lr-code-editor>
    `);
    const root = editor.shadowRoot!;
    const frame = root.querySelector<HTMLElement>('[part="editor"]')!;
    const lineHeight = Number.parseFloat(getComputedStyle(editor.input!).lineHeight);
    editor.scrollPosition({ top: 700 + 41 * lineHeight });
    await waitUntil(
      () => root.querySelector('.gutter-line')?.textContent === '22',
      'The gutter window omitted the visible lines after the padding',
    );
    const visible = Array.from(root.querySelectorAll('.gutter-line'))
      .find(line => line.textContent === '42')!;
    expect(visible.getBoundingClientRect().top)
      .to.be.closeTo(frame.getBoundingClientRect().top + frame.clientTop, 1);
  });
}

it('caps the editor scroll viewport when a maximum block size is supplied', async () => {
  const editor = await fixture<LyraCodeEditor>(html`
    <lr-code-editor resize="auto" style="block-size: 24rem" .value=${'one line\n'.repeat(60)}>
    </lr-code-editor>
  `);
  const viewport = editor.shadowRoot!.querySelector<HTMLElement>('[part="editor"]')!;
  expect(getComputedStyle(viewport).maxBlockSize).to.equal('none');
  editor.style.setProperty('--lr-code-editor-max-block-size', '12rem');
  expect(viewport.clientHeight).to.be.at.most(192);
  expect(viewport.scrollHeight).to.be.greaterThan(viewport.clientHeight);
});
