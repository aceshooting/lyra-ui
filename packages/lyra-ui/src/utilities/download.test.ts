import { expect } from '@open-wc/testing';
import { downloadBlob } from './download.js';
import { downloadBlob as csvDownloadBlob } from '../components/utility/export-button/csv.js';

describe('downloadBlob', () => {
  it('clicks a download anchor with the given name and mime type, then revokes the URL', () => {
    const created: string[] = [];
    const revoked: string[] = [];
    const types: string[] = [];
    const urlApi = URL;
    const originalCreate = urlApi.createObjectURL;
    const originalRevoke = urlApi.revokeObjectURL;
    const names: string[] = [];
    const timers: { handler: () => void; delay: number }[] = [];
    const originalSetTimeout = window.setTimeout;
    const originalClick = HTMLAnchorElement.prototype.click;
    urlApi.createObjectURL = (blob: Blob | MediaSource): string => {
      types.push((blob as Blob).type);
      created.push('blob:test');
      return 'blob:test';
    };
    urlApi.revokeObjectURL = (url: string): void => {
      revoked.push(url);
    };
    window.setTimeout = ((handler: () => void, delay: number): number => {
      timers.push({ handler, delay });
      return 0;
    }) as typeof window.setTimeout;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement): void {
      names.push(this.download);
    };
    try {
      downloadBlob('a,b', 'data.csv', 'text/csv');
      expect(names).to.deep.equal(['data.csv']);
      expect(types).to.deep.equal(['text/csv']);
      expect(created.length).to.equal(1);
      expect(revoked).to.deep.equal([]);
      expect(timers.map((timer) => timer.delay)).to.deep.equal([5000]);
      timers[0]!.handler();
      expect(revoked).to.deep.equal(['blob:test']);
    } finally {
      urlApi.createObjectURL = originalCreate;
      urlApi.revokeObjectURL = originalRevoke;
      window.setTimeout = originalSetTimeout;
      HTMLAnchorElement.prototype.click = originalClick;
    }
  });

  it('is the same function the csv subpath still exports', () => {
    expect(csvDownloadBlob).to.equal(downloadBlob);
  });

  it('refuses a document without a browsing context', () => {
    const detached = document.implementation.createHTMLDocument('x');
    expect(() => downloadBlob('x', 'x.txt', 'text/plain', detached)).to.throw('browsing context');
  });
});
