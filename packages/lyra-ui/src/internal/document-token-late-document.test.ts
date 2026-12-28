import { expect } from '@open-wc/testing';

// This file must not import a Lyra module statically: the layer text has to be in memory while the
// fallback module is still on its way.
describe('document token layer: a document that joins between the two imports', () => {
  it('fills the sheets of a second document when only the layer text has arrived', async () => {
    await import('./document-token-css.generated.js');
    const tokens = await import('./document-tokens.js');
    tokens.adoptLyraTokens(document);
    await import('./document-token-css.generated.js');
    await Promise.resolve();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      const space = () => frame.contentWindow!.getComputedStyle(doc.body).getPropertyValue('--lr-space-m').trim();
      tokens.adoptLyraTokens(doc);
      expect(space(), 'at once').to.equal('0.75rem');
      expect(doc.adoptedStyleSheets.filter((sheet) => sheet.cssRules.length === 0).length, 'empty sheets').to.equal(0);
      await tokens.lyraTokenLayerPending();
      tokens.adoptLyraTokens(doc);
      expect(space(), 'with the fallback module').to.equal('0.75rem');
    } finally {
      frame.remove();
    }
  });
});
