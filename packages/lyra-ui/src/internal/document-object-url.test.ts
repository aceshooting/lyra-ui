import { expect } from '@open-wc/testing';
import { DocumentObjectUrl, readDocumentObjectUrl } from './document-object-url.js';

describe('DocumentObjectUrl', () => {
  const owner = new DocumentObjectUrl();
  afterEach(() => owner.clear());

  it('reuses the URL for the same blob and revokes it on replacement and clear', async () => {
    const data = new Blob(['document']);
    const first = owner.get(window, data);
    expect(owner.get(window, data)).to.equal(first);
    const response = readDocumentObjectUrl(window, first);
    expect(response?.headers.get('content-length')).to.equal('8');
    expect(await response?.text()).to.equal('document');

    const second = owner.get(window, new Blob(['replacement']));
    expect(second).to.not.equal(first);
    expect(readDocumentObjectUrl(window, first)).to.equal(undefined);
    expect(await fetch(first).then(() => false, () => true)).to.equal(true);

    owner.clear();
    expect(readDocumentObjectUrl(window, second)).to.equal(undefined);
    expect(await fetch(second).then(() => false, () => true)).to.equal(true);
  });

  it('scopes byte lookup to the creating window and replaces URLs on a realm change', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const view = frame.contentDocument?.defaultView;
      if (!view) throw new Error('Missing iframe window');
      const data = new view.Blob(['foreign']);
      const first = owner.get(view, data);
      expect(readDocumentObjectUrl(window, first)).to.equal(undefined);
      const response = readDocumentObjectUrl(view, first);
      expect(response instanceof view.Response).to.equal(true);
      expect(await response?.text()).to.equal('foreign');

      const second = owner.get(window, data);
      expect(second).to.not.equal(first);
      expect(readDocumentObjectUrl(view, first)).to.equal(undefined);
      expect(await readDocumentObjectUrl(window, second)?.text()).to.equal('foreign');
    } finally {
      owner.clear();
      frame.remove();
    }
  });

  it('exposes passive URLs for downloads and preserves the original type for local readers', async () => {
    for (const type of ['text/html', 'application/xhtml+xml', 'image/svg+xml', 'application/xml']) {
      const url = owner.get(window, new Blob(['markup'], { type }));
      expect((await fetch(url)).headers.get('content-type')).to.equal('application/octet-stream');
      expect(readDocumentObjectUrl(window, url)?.headers.get('content-type')).to.equal(type);
    }
    const audio = owner.get(window, new Blob(['media'], { type: 'audio/mpeg' }));
    expect((await fetch(audio)).headers.get('content-type')).to.equal('audio/mpeg');
  });
});
