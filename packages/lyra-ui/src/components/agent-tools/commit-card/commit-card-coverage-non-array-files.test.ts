import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-commit-card.js';
import type { CommitFileChange, LyraCommitCard } from '../../lr-commit-card.js';

const filePaths = (el: LyraCommitCard): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="file-path"]')].map((path) => path.textContent?.trim() ?? '');

describe('<lr-commit-card> non-array files', () => {
  it('lists no files for a non-array value and lists them once an array is assigned', async () => {
    const el = await fixture<LyraCommitCard>(html`<lr-commit-card hash="abc1234" message="Fix the parser" files-expanded
      .files=${{ path: 'src/parser.ts', status: 'modified', additions: 2, deletions: 1 }}></lr-commit-card>`);
    expect(filePaths(el)).to.deep.equal([]);

    el.files = [{ path: 'src/parser.ts', status: 'modified', additions: 2, deletions: 1 }] as CommitFileChange[];
    await el.updateComplete;
    expect(filePaths(el)).to.have.length(1);
    expect(filePaths(el)[0]).to.contain('src/parser.ts');
  });
});
