import { expect } from '@open-wc/testing';
import { render } from 'lit';
import { renderFormatButton, type FormatButtonOptions } from './format-toolbar.js';


it('names chords per platform and leaves an unpressable button without a pressed state', () => {
  const words = () => ({ control: 'Ctrl', shift: 'Shift', alt: 'Alt' });
  const host = document.createElement('div');
  document.body.append(host);
  try {
    for (const [isMac, pressed] of [[true, true], [false, false], [false, undefined]] as const) {
      render(renderFormatButton({ action: 'bold', pressed, isMac, words, label: 'Bold', tabStop: true } as FormatButtonOptions), host);
      const button = host.querySelector('button')!;
      expect(button.getAttribute('aria-pressed')).to.equal(pressed === undefined ? null : String(pressed));
      expect(button.part.contains('toolbar-button-pressed')).to.equal(pressed === true);
      expect(button.title).to.include(isMac ? '\u2318B' : 'Ctrl+B');
    }
  } finally {
    host.remove();
  }
});

it('names every kind of chord for both platforms', () => {
  const host = document.createElement('div');
  const chord = (action: FormatButtonOptions['action'], isMac: boolean): (string | null)[] => {
    render(renderFormatButton({
      action, label: action, tabStop: false, disabled: false, isMac,
      words: () => ({ control: 'Ctrl', shift: 'Shift', alt: 'Alt' }), onMouseDown: () => {}, onClick: () => {},
    }), host);
    const button = host.querySelector('button')!;
    return [button.getAttribute('title'), button.getAttribute('aria-keyshortcuts')];
  };
  expect(chord('code-block', true)[0]).to.equal('⌥⌘C');
  expect(chord('code-block', false)[0]).to.equal('Ctrl+Alt+C');
  expect(chord('redo', true)[0]).to.equal('⇧⌘Z');
  expect(chord('redo', false)[0]).to.equal('Ctrl+Shift+Z');
  expect(chord('quote', true)).to.deep.equal(['⇧⌘.', 'Meta+Shift+.']);
  expect(chord('quote', false)).to.deep.equal(['Ctrl+Shift+.', 'Control+Shift+.']);
  expect(chord('heading', true)).to.deep.equal([null, null]);
});
