import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { preserveRangeKeyboardShortcut } from './range-keyboard-shortcut.js';

describe('preserveRangeKeyboardShortcut', () => {
  it('ignores synthetic and already handled key events', async () => {
    const range = await fixture<HTMLInputElement>(html`<input type="range" min="0" max="10" value="5" />`);
    let inputs = 0;
    range.addEventListener('input', () => { inputs++; });
    const synthetic = new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true });
    range.addEventListener('keydown', preserveRangeKeyboardShortcut);
    range.dispatchEvent(synthetic);
    range.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(inputs).to.equal(0);
    expect(range.value).to.equal('5');
  });

  it('keeps the value when a modified arrow key would step a native range', async () => {
    const range = await fixture<HTMLInputElement>(html`<input type="range" min="0" max="10" value="5" />`);
    range.addEventListener('keydown', preserveRangeKeyboardShortcut);
    const outer: string[] = [];
    range.parentElement!.addEventListener('input', () => outer.push('input'));
    await focusByKeyboard(range);
    await sendKeys({ press: 'Shift+ArrowRight' });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(range.value).to.equal('5');
    expect(outer).to.deep.equal([]);
  });

  it('schedules listener cleanup on the range owner window rather than the ambient global', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const iframeDoc = iframe.contentDocument!;
    const iframeWin = iframe.contentWindow!;
    const range = iframeDoc.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '10';
    range.value = '5';
    iframeDoc.body.append(range);
    range.addEventListener('keydown', preserveRangeKeyboardShortcut);

    const mainDescriptor = Object.getOwnPropertyDescriptor(window, 'setTimeout');
    const iframeDescriptor = Object.getOwnPropertyDescriptor(iframeWin, 'setTimeout');
    const origMainSetTimeout = window.setTimeout.bind(window);
    const origIframeSetTimeout = iframeWin.setTimeout.bind(iframeWin);
    let mainZeroTimeouts = 0;
    let iframeZeroTimeouts = 0;

    Object.defineProperty(window, 'setTimeout', {
      configurable: true,
      writable: true,
      value: (handler: TimerHandler, timeout?: number) => {
        if (timeout === 0) mainZeroTimeouts += 1;
        return origMainSetTimeout(handler, timeout);
      },
    });
    Object.defineProperty(iframeWin, 'setTimeout', {
      configurable: true,
      writable: true,
      value: (handler: TimerHandler, timeout?: number) => {
        if (timeout === 0) iframeZeroTimeouts += 1;
        return origIframeSetTimeout(handler, timeout);
      },
    });

    try {
      range.focus();
      await sendKeys({ press: 'Shift+ArrowRight' });
      await new Promise((resolve) => origMainSetTimeout(resolve, 20));
      expect(iframeZeroTimeouts, 'uses owner window setTimeout for cleanup').to.be.greaterThan(0);
      expect(mainZeroTimeouts, 'does not schedule cleanup on ambient window').to.equal(0);
      expect(range.value).to.equal('5');
    } finally {
      if (mainDescriptor) Object.defineProperty(window, 'setTimeout', mainDescriptor);
      else window.setTimeout = origMainSetTimeout;
      if (iframeDescriptor) Object.defineProperty(iframeWin, 'setTimeout', iframeDescriptor);
      else iframeWin.setTimeout = origIframeSetTimeout;
      iframe.remove();
    }
  });
});
