import { expect } from '@open-wc/testing';
import { downloadBlob, downloadUrl } from './download.js';
import { MAX_TIMEOUT_MS } from './numbers.js';

describe('downloadBlob revokeDelayMs', () => {
  function captureDownload(run: () => void): {
    names: string[];
    types: string[];
    delays: number[];
    revokedBeforeTimers: string[];
    revokedAfterTimers: string[];
  } {
    const names: string[] = [];
    const types: string[] = [];
    const revoked: string[] = [];
    const timers: Array<{ handler: () => void; delay: number }> = [];
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const originalSetTimeout = window.setTimeout;
    const originalClick = HTMLAnchorElement.prototype.click;
    let counter = 0;
    URL.createObjectURL = (blob: Blob | MediaSource): string => {
      counter += 1;
      types.push((blob as Blob).type);
      return `blob:download-${counter}`;
    };
    URL.revokeObjectURL = (url: string): void => {
      revoked.push(url);
    };
    window.setTimeout = ((handler: () => void, delay: number): number => {
      timers.push({ handler, delay });
      return timers.length;
    }) as typeof window.setTimeout;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement): void {
      names.push(this.download);
    };
    try {
      run();
      const revokedBeforeTimers = [...revoked];
      for (const timer of timers) timer.handler();
      return {
        names,
        types,
        delays: timers.map((timer) => timer.delay),
        revokedBeforeTimers,
        revokedAfterTimers: [...revoked],
      };
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      window.setTimeout = originalSetTimeout;
      HTMLAnchorElement.prototype.click = originalClick;
    }
  }

  it('defaults to 5000 ms and respects explicit finite revokeDelayMs values', () => {
    const capture = captureDownload(() => {
      downloadBlob('a,b', 'default.csv', 'text/csv');
      downloadBlob('a,b', 'undefined-opt.csv', 'text/csv', document, {});
      downloadBlob('a,b', 'slow.csv', 'text/csv', document, { revokeDelayMs: 12000 });
      downloadBlob('a,b', 'immediate.csv', 'text/csv', document, { revokeDelayMs: 0 });
    });
    expect(capture.names).to.deep.equal(['default.csv', 'undefined-opt.csv', 'slow.csv', 'immediate.csv']);
    expect(capture.delays).to.deep.equal([5000, 5000, 12000, 0]);
    expect(capture.revokedBeforeTimers).to.deep.equal([]);
    expect(capture.revokedAfterTimers).to.deep.equal([
      'blob:download-1',
      'blob:download-2',
      'blob:download-3',
      'blob:download-4',
    ]);
  });

  it('clamps out-of-range delays and falls back to 5000 ms for non-finite values', () => {
    const capture = captureDownload(() => {
      downloadBlob('x', 'neg.txt', 'text/plain', document, { revokeDelayMs: -50 });
      downloadBlob('x', 'nan.txt', 'text/plain', document, { revokeDelayMs: Number.NaN });
      downloadBlob('x', 'inf.txt', 'text/plain', document, { revokeDelayMs: Number.POSITIVE_INFINITY });
      downloadBlob('x', 'ninf.txt', 'text/plain', document, { revokeDelayMs: Number.NEGATIVE_INFINITY });
      downloadBlob('x', 'huge.txt', 'text/plain', document, { revokeDelayMs: MAX_TIMEOUT_MS + 5000 });
    });
    expect(capture.delays).to.deep.equal([0, 5000, 5000, 5000, MAX_TIMEOUT_MS]);
  });

  it('refuses a detached document even when options are passed', () => {
    const detached = document.implementation.createHTMLDocument('detached');
    expect(() => downloadBlob('x', 'x.txt', 'text/plain', detached, { revokeDelayMs: 1000 }))
      .to.throw('browsing context');
  });
});

it('refuses a download from a document without a browsing context', () => {
  expect(() => downloadUrl('data:,x', 'x.txt', document.implementation.createHTMLDocument(''))).to.throw('without a browsing context');
});
