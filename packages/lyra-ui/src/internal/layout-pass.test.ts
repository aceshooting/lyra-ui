import { aTimeout, expect, nextFrame } from '@open-wc/testing';
import { requestLayoutPass } from './layout-pass.js';

describe('requestLayoutPass', () => {
  it('runs every read before any write, once per key, before the next paint', async () => {
    const log: string[] = [];
    const first = {}, second = {};
    requestLayoutPass(document, first, () => { log.push('stale read'); return undefined; });
    requestLayoutPass(document, first, () => { log.push('read 1'); return () => log.push('write 1'); });
    requestLayoutPass(document, second, () => { log.push('read 2'); return () => log.push('write 2'); });
    expect(log).to.deep.equal([]);
    await nextFrame();
    expect(log).to.deep.equal(['read 1', 'read 2', 'write 1', 'write 2']);
  });

  it('gives a read requested by a write its own pass', async () => {
    const log: string[] = [];
    const key = {};
    requestLayoutPass(document, key, () => () => {
      log.push('write');
      requestLayoutPass(document, key, () => { log.push('second pass'); return undefined; });
    });
    await nextFrame();
    expect(log).to.deep.equal(['write']);
    await nextFrame();
    expect(log).to.deep.equal(['write', 'second pass']);
  });

  it('keeps going after a failing read and reports its error', async () => {
    const reported: string[] = [];
    const previous = window.onerror;
    window.onerror = (message) => { reported.push(String(message)); return true; };
    // The runner logs every uncaught error. Keep only this injected one out of the strict console.
    const consoleError = console.error;
    console.error = (...args: unknown[]) => {
      if (args[0] instanceof Error && args[0].message === 'unreadable box') return;
      consoleError(...args);
    };
    try {
      let ran = false;
      requestLayoutPass(document, {}, () => { throw new Error('unreadable box'); });
      requestLayoutPass(document, {}, () => () => { ran = true; });
      await nextFrame();
      await aTimeout(0);
      expect(ran).to.equal(true);
      expect(reported.some((message) => message.includes('unreadable box'))).to.equal(true);
    } finally {
      window.onerror = previous;
      console.error = consoleError;
    }
  });
});
