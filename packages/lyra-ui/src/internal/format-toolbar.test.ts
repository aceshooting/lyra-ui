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
