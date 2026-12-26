import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-av-player.js';
import '../lr-image-viewer.js';
import { wav } from '../../../test/wav-fixture.js';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

it('puts no source-policy comments into the rendered markers of av-player and image-viewer', async () => {
  const src = URL.createObjectURL(wav(2));
  try {
    const hosts = await fixture<HTMLElement>(html`<div>
      <lr-av-player src=${src} .highlights=${[{ id: 'a', anchor: { kind: 'time-range', start: 0, end: 1 } }]}></lr-av-player>
      <lr-image-viewer src=${PIXEL} .highlights=${[{ id: 'b', anchor: { kind: 'region', page: 1, rect: { x: 1, y: 1, width: 50, height: 50 } } }]}></lr-image-viewer>
    </div>`);
    for (const [tag, part] of [['lr-av-player', 'timeline-marker'], ['lr-image-viewer', 'highlight']]) {
      const root = hosts.querySelector(tag!)!.shadowRoot!;
      await waitUntil(() => root.querySelector(`[part="${part}"]`) !== null, `${tag} marker`, { timeout: 5000 });
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
      const leaked: string[] = [];
      while (walker.nextNode()) if (walker.currentNode.nodeValue!.includes('exempt')) leaked.push(walker.currentNode.nodeValue!);
      expect(leaked, tag).to.deep.equal([]);
    }
  } finally {
    URL.revokeObjectURL(src);
  }
});
