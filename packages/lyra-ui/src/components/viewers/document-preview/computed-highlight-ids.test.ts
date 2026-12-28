import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-document-compare.js';
import '../../lr-document-preview.js';
import '../../lr-page-rail.js';
import '../../lr-terminal.js';
import type { LyraDocumentCompare } from '../../lr-document-compare.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';

const highlight = (id: string): LyraHighlight =>
  ({ id, anchor: { kind: 'region', page: 1, rect: { x: 0, y: 0, width: 10, height: 10 } } });

/** A record whose `id` runs `read` first. */
function computed(id: string, read: () => void): LyraHighlight {
  return Object.defineProperty({ ...highlight('') }, 'id', {
    configurable: true, enumerable: true, get: () => { read(); return id; },
  });
}

type Highlighted = HTMLElement & { highlights: readonly LyraHighlight[]; updateComplete: Promise<unknown> };

describe('a computed highlight id that assigns a newer list', () => {
  for (const name of ['lr-document-preview', 'lr-page-rail', 'lr-terminal']) {
    it(`leaves the newer list in <${name}>`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      const el = document.createElement(name) as Highlighted;
      wrapper.append(el);
      const newer = [highlight('b')];
      el.highlights = [computed('a', () => { el.highlights = newer; })];
      expect(el.highlights.map(({ id }) => id)).to.deep.equal(['b']);
      const snapshot = el.highlights;
      el.highlights = newer;
      expect(el.highlights === snapshot, 'the newer list is the remembered one').to.equal(true);
      await el.updateComplete;
    });
  }

  it('leaves the newer version in <lr-document-compare>', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare></lr-document-compare>`);
    for (const side of ['oldVersion', 'newVersion'] as const) {
      const newer = { id: 'b', name: 'B' };
      el[side] = { id: 'a', name: 'A', highlights: [computed('a', () => { el[side] = newer; })] };
      expect(el[side]?.id).to.equal('b');
      const snapshot = el[side];
      el[side] = newer;
      expect(el[side] === snapshot).to.equal(true);
    }
  });
});
