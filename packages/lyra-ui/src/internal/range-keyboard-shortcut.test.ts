import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { preserveRangeKeyboardShortcut, resolveTimeRangeKeyboardTarget } from './range-keyboard-shortcut.js';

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

describe('resolveTimeRangeKeyboardTarget', () => {
  it('resolves min, max, and stepped moves cleanly', () => {
    const base = { current: 20, lo: 0, hi: 100, reachableMin: 0, reachableMax: 80, step: 5 };
    expect(resolveTimeRangeKeyboardTarget({ ...base, action: 'min' })).to.equal(0);
    expect(resolveTimeRangeKeyboardTarget({ ...base, action: 'max' })).to.equal(80);
    expect(resolveTimeRangeKeyboardTarget({ ...base, action: 1 })).to.equal(25);
    expect(resolveTimeRangeKeyboardTarget({ ...base, action: -1 })).to.equal(15);
    expect(resolveTimeRangeKeyboardTarget({ ...base, action: 10 })).to.equal(70);
  });

  it('uses 1% of the domain span when step is zero or non-positive', () => {
    expect(resolveTimeRangeKeyboardTarget({
      action: 1, current: 20, lo: 0, hi: 200, reachableMin: 0, reachableMax: 150, step: 0,
    })).to.equal(22);
    expect(resolveTimeRangeKeyboardTarget({
      action: -10, current: 50, lo: 0, hi: 100, reachableMin: 0, reachableMax: 100, step: -5,
    })).to.equal(40);
    expect(resolveTimeRangeKeyboardTarget({
      action: 1, current: 10, lo: 10, hi: 10, reachableMin: 10, reachableMax: 10, step: 0,
    })).to.equal(undefined);
  });

  it('clamps to reachable bounds instead of stalling on IEEE-754 overflow', () => {
    expect(resolveTimeRangeKeyboardTarget({
      action: 10, current: 0, lo: -1e308, hi: 1e308, reachableMin: -1e308, reachableMax: 1e308, step: 1e308,
    })).to.equal(1e308);
    expect(resolveTimeRangeKeyboardTarget({
      action: -10, current: 0, lo: -1e308, hi: 1e308, reachableMin: -5e307, reachableMax: 1e308, step: 1e308,
    })).to.equal(-5e307);
    expect(resolveTimeRangeKeyboardTarget({
      action: 1, current: 1e308, lo: -1e308, hi: 1e308, reachableMin: -1e308, reachableMax: 1e308, step: 1e308,
    })).to.equal(1e308);
    expect(resolveTimeRangeKeyboardTarget({
      action: 1, current: 0, lo: -1e308, hi: 1e308, reachableMin: -1e308, reachableMax: 1e308, step: 0,
    })).to.equal(2e306);
  });
});

it('lets an application input event through while a modified arrow key is being handled', async () => {
  const range = await fixture<HTMLInputElement>(html`<input type="range" min="0" max="10" value="5">`);
  let heard = 0;
  range.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight') return;
    preserveRangeKeyboardShortcut(event);
    range.dispatchEvent(new Event('input'));
  });
  range.addEventListener('input', (event) => { if (!event.isTrusted) heard += 1; });
  await focusByKeyboard(range);
  await sendKeys({ press: 'Shift+ArrowRight' });
  expect(heard).to.equal(1);
  expect(range.value).to.equal('5');
});
