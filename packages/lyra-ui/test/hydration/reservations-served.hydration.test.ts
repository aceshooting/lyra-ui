import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

const template = html`<main>
  <lr-progress-bar value="40"></lr-progress-bar>
  <lr-progress-bar value="40">Uploading</lr-progress-bar>
  <p>after</p>
  <lr-radio value="a">Basic</lr-radio><span>after</span>
  <div><lr-radio appearance="button" value="b">Pro</lr-radio><span>after</span></div>
  <div><lr-radio-button value="c">Team</lr-radio-button><span>after</span></div>
  <p>end</p>
</main>`;

async function stylesheet(doc: Document, name: string): Promise<void> {
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(`../../src/styles/${name}`, import.meta.url).href;
  const loaded = new Promise((resolve, reject) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', reject, { once: true });
  });
  doc.head.append(link);
  await loaded;
}

// A frame has its own registry, so the served elements stay undefined there, as before their script.
for (const width of [320, 600]) {
  it(`reservations.css adds no room to served elements that already have their content at ${width}px`, async () => {
    const served = await ssrStaticDocument(template);
    const markup = served.body.getHTML({
      serializableShadowRoots: true,
      shadowRoots: [...served.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []),
    });
    const frame = document.createElement('iframe');
    frame.style.cssText = `inline-size:${width}px;block-size:600px`;
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      (doc.body as HTMLElement & { setHTMLUnsafe(html: string): void }).setHTMLUnsafe(markup);
      await stylesheet(doc, 'tokens-root.css');
      const boxes = (): string[] => [...doc.querySelectorAll('main *')].map((node) => {
        const { x, y, width: inline, height } = node.getBoundingClientRect();
        return [node.localName, ...[x, y, inline, height].map(Math.round)].join(' ');
      });
      expect(doc.querySelectorAll('main :not(:defined)').length, 'nothing is registered').to.equal(5);
      expect(doc.querySelectorAll('main *')[0]!.shadowRoot !== null, 'the content is served').to.equal(true);
      const plain = boxes();
      await stylesheet(doc, 'reservations.css');
      expect(boxes()).to.deep.equal(plain);
    } finally {
      frame.remove();
    }
  });
}
