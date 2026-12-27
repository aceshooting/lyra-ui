import { expect, waitUntil } from '@open-wc/testing';
import { DOCUMENT_TOKEN_CSS } from './document-token-css.generated.js';
import { DOCUMENT_TOKEN_LAYER_ID, DOCUMENT_TOKEN_SENTINEL } from './document-tokens.generated.js';
import { ensureLyraTokens, lyraTokenLayerPending } from './document-tokens.js';

describe('document token layer: media queries in an application root', () => {
  const wide = '(min-width: 900px)';

  function frameWith(): { frame: HTMLIFrameElement; doc: Document } {
    const frame = document.body.appendChild(document.createElement('iframe'));
    return { frame, doc: frame.contentDocument! };
  }
  function styleWith(doc: Document, text: string, media = ''): HTMLStyleElement {
    const style = doc.createElement('style');
    style.media = media;
    style.textContent = text;
    return style;
  }
  /** What an element does when it connects below `parent`. */
  async function connectProbe(doc: Document, parent: Element = doc.body): Promise<void> {
    ensureLyraTokens(parent.appendChild(doc.createElement('div')));
    await lyraTokenLayerPending();
    await new Promise((resolve) => setTimeout(resolve));
  }

  const responsiveInRoot: Record<string, (root: ShadowRoot) => void> = {
    'an adopted sheet': (root) => {
      const sheet = new (root.ownerDocument.defaultView as Window & typeof globalThis).CSSStyleSheet({ media: wide });
      sheet.replaceSync(DOCUMENT_TOKEN_CSS);
      root.adoptedStyleSheets = [sheet];
    },
    'a style element': (root) => { root.prepend(styleWith(root.ownerDocument, DOCUMENT_TOKEN_CSS, wide)); },
    'a media rule': (root) => {
      root.prepend(styleWith(root.ownerDocument, `@media ${wide} { :root { ${DOCUMENT_TOKEN_SENTINEL}: ${DOCUMENT_TOKEN_LAYER_ID}; } }`));
    },
  };
  for (const [name, provide] of Object.entries(responsiveInRoot)) {
    it(`gives way to ${name} in an application root when its media query starts to match, and returns when it stops`, async () => {
      const { frame, doc } = frameWith();
      frame.style.width = '600px';
      try {
        const roots: ShadowRoot[] = [];
        for (let count = 0; count < 2; count += 1) {
          const root = doc.body.appendChild(doc.createElement('div')).attachShadow({ mode: 'open' });
          root.innerHTML = '<section class="lr-dark"></section>';
          provide(root);
          roots.push(root);
        }
        const given = roots[0]!.adoptedStyleSheets.length;
        const copies = () => roots.map((root) => root.adoptedStyleSheets.length - given).join();
        for (const root of roots) await connectProbe(doc, root.querySelector('section')!);
        expect(copies()).to.equal('1,1');
        frame.style.width = '1000px';
        await waitUntil(() => copies() === '0,0', 'the roots keep their own sheets only');
        frame.style.width = '600px';
        await waitUntil(() => copies() === '1,1', 'the constructed copy is back');

        const away = roots[1]!.host;
        away.remove();
        frame.style.width = '1000px';
        await waitUntil(() => copies() === '0,1', 'a root outside the document waits');
        doc.body.append(away);
        ensureLyraTokens(roots[1]!.querySelector('section > div')!);
        await waitUntil(() => copies() === '0,0', 'and is checked when it returns');
        frame.style.width = '600px';
        await waitUntil(() => copies() === '1,1', 'and follows the query again');
      } finally {
        frame.remove();
      }
    });
  }
});
