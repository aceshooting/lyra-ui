import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraHierarchyQuery, LyraHierarchySource } from '../../../data-sources.js';
import type { FileTreeNode, LyraFileTree } from './file-tree.class.js';
import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import '../../lr-file-tree.js';

function provider(value: FileTreeNode): LyraHierarchySource<FileTreeNode, LyraHierarchyQuery> {
  return { revision: 1, async project(request) {
    const row = { key: 'src/file.ts', value, parentKey: null, level: 1, position: 1, setSize: 1,
      childCount: 0, expanded: false, selected: request.action.type === 'select' && request.action.selected };
    return { state: 'files', total: 1,
      rows: { count: 1, keyAt: () => row.key, indexOfKey: (key: string | number) => key === row.key ? 0 : -1, itemAt: () => row },
      ...(request.action.type === 'reveal' ? { focusIndex: 0 } : {}) };
  } };
}

function row(element: LyraFileTree): HTMLElement | null {
  return element.shadowRoot!.querySelector('[part~="source-row"]');
}

describe('file tree source display values', () => {
  const invalid: [string, FileTreeNode][] = [
    ['a mismatched domain path', { path: 'other/file.ts', name: 'Invalid' }],
    ['combined name and MIME type overflow', { path: 'src/file.ts', name: 'a'.repeat(32_768), mimeType: 'b'.repeat(32_769) }],
    ['an individually oversized name', { path: 'src/file.ts', name: 'a'.repeat(65_537) }],
    ['an individually oversized MIME type', { path: 'src/file.ts', name: '', mimeType: 'b'.repeat(65_537) }],
  ];
  for (const [name, value] of invalid) it(`rejects ${name} and restores valid source rows`, async () => {
    const element = await fixture<LyraFileTree>(html`<lr-file-tree label="Files" .treeSource=${provider(value)}
      .strings=${{ treeSourceError: 'Files unavailable' }}></lr-file-tree>`);
    await waitUntil(() => Boolean(element.shadowRoot!.querySelector('[part~="source-error"]')));
    expect(element.shadowRoot!.querySelector('[part~="source-error"]')?.textContent).to.contain('Files unavailable');
    expect(element.shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(0);
    expect(await element.revealSourceKey('src/file.ts')).to.equal(false);
    element.treeSource = provider({ path: 'src/file.ts', name: 'Recovered' });
    await waitUntil(() => row(element)?.textContent?.includes('Recovered') === true);
    expect(element.shadowRoot!.querySelectorAll('[part~="source-error"]').length).to.equal(0);
    expect(await element.revealSourceKey('src/file.ts')).to.equal(true);
  });

  it('accepts the exact aggregate name and MIME type budget without truncating event metadata', async () => {
    const name = 'a'.repeat(32_768), mimeType = 'b'.repeat(32_768);
    const element = await fixture<LyraFileTree>(html`<lr-file-tree label="Files"
      .treeSource=${provider({ path: 'src/file.ts', name, mimeType })}></lr-file-tree>`);
    await waitUntil(() => row(element) !== null);
    expect(row(element)?.getAttribute('aria-label')).to.equal(name);
    const selected: FileTreeNode[] = [];
    element.addEventListener('lr-file-select', event => selected.push(event.detail.node));
    row(element)!.click();
    await waitUntil(() => selected.length === 1);
    expect(selected[0]?.name).to.equal(name);
    expect(selected[0]?.mimeType).to.equal(mimeType);
    expect(Object.isFrozen(selected[0])).to.equal(true);
  });

  for (const [kind, name] of [['an omitted', undefined], ['an empty', ''], ['a whitespace-only', ' \t ']] as const) it(`names ${kind} display name from the file path`, async () => {
    const element = await fixture<LyraFileTree>(html`<lr-file-tree label="Files"
      .treeSource=${provider({ path: 'src/file.ts', name, kind: 'directory' })}></lr-file-tree>`);
    await waitUntil(() => row(element) !== null);
    const expected = name === undefined ? 'file.ts' : 'src/file.ts';
    expect(row(element)?.getAttribute('aria-label')).to.equal(expected);
    expect(row(element)?.querySelector('[part~="source-label"]')?.textContent?.trim()).to.equal(expected);
    await expect(element).to.be.accessible();
  });

  for (const field of ['name', 'mimeType', 'gitStatus', 'additions', 'deletions'] as const) {
    it(`rejects an accessor-backed ${field} without evaluating it`, async () => {
      let reads = 0;
      const value: FileTreeNode = { path: 'src/file.ts', name: 'File' };
      Object.defineProperty(value, field, { get() { reads++; return 'unsafe'; } });
      const element = await fixture<LyraFileTree>(html`<lr-file-tree label="Files" .treeSource=${provider(value)}></lr-file-tree>`);
      await waitUntil(() => Boolean(element.shadowRoot!.querySelector('[part~="source-error"]')));
      expect(reads).to.equal(0);
      expect(element.shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(0);
    });
  }
  it('names a source row from its visible name, diff summary and status', async () => {
    const element = await fixture<LyraFileTree>(html`<lr-file-tree label="Files"
      .treeSource=${provider({ path: 'src/file.ts', name: 'file.ts', gitStatus: 'modified', additions: 3, deletions: 1 })}></lr-file-tree>`);
    await waitUntil(() => row(element) !== null);
    expect(row(element)?.getAttribute('aria-label')).to.equal('file.ts +3 -1 Modified');
    const label = row(element)!.querySelector('[part~="source-label"]')!;
    const spans = [...label.querySelectorAll('span')];
    expect(spans.map(span => [span.textContent?.trim(), span.getAttribute('role'), span.getAttribute('aria-label')]))
      .to.deep.equal([['file.ts', null, null], ['+3 -1', null, null], ['M', 'img', 'Modified']]);
    expect(label.textContent?.replace(/\s+/g, ' ').trim()).to.equal('file.ts +3 -1 M');
    await expect(element).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(element, [{ target: row(element)!, label: spans.slice(0, 2),
      reason: 'The status letter is symbolic; its image name is part of the row name.' }]);
  });
});

it('announces a changed source total through the document live region', async () => {
  const files = provider({ path: 'src/file.ts', name: 'File' });
  const project = files.project;
  files.project = async request => ({
    ...await project(request),
    total: request.action.type === 'select' ? 2 : 1,
  });
  const element = await fixture<LyraFileTree>(html`<lr-file-tree label="Files" .treeSource=${files}
    .strings=${{ treeSourceSummary: 'File results: {visible} of {total}' }}></lr-file-tree>`);
  await waitUntil(() => row(element) !== null);
  row(element)!.click();
  await waitUntil(() => [...document.querySelectorAll('[data-lr-live-region] > div')]
    .some(node => node.textContent === 'File results: 1 of 2'));
});
