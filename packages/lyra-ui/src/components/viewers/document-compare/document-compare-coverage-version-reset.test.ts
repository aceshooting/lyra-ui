import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-document-compare.js';
import type { LyraDocumentCompare } from '../../lr-document-compare.js';

type Version = NonNullable<LyraDocumentCompare['oldVersion']>;

function previews(el: LyraDocumentCompare): string[] {
  return [...el.shadowRoot!.querySelectorAll('lr-document-preview')].map((preview) => preview.getAttribute('filename') ?? '');
}

describe('lr-document-compare rejected version reset', () => {
  for (const side of ['oldVersion', 'newVersion'] as const) {
    it(`re-admits a corrected ${side} record only after the rejected one is cleared`, async () => {
      const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side"></lr-document-compare>`);
      // A record without a string name is rejected and renders as an unset pane.
      const record: Record<string, unknown> = { id: 'draft', name: 42, text: 'Draft text' };
      el[side] = record as unknown as Version;
      await el.updateComplete;
      expect(el[side]).to.equal(undefined);
      expect(previews(el)).to.deep.equal([]);

      // Fixing the same object in place and re-assigning it is still a no-op.
      record['name'] = 'draft.txt';
      el[side] = record as unknown as Version;
      await el.updateComplete;
      expect(el[side]).to.equal(undefined);

      // Clearing drops the rejected source, so the corrected object is projected afresh.
      el[side] = undefined;
      el[side] = record as unknown as Version;
      await el.updateComplete;
      expect(el[side]?.name).to.equal('draft.txt');
      expect(previews(el)).to.deep.equal(['draft.txt']);
    });
  }
});
