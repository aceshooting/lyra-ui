import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, fixture, waitUntil } from '@open-wc/testing';

type Item = HTMLElement & { expanded: boolean; readonly nodeLabel: string; updateComplete: Promise<boolean> };
type Tree = HTMLElement & { updateComplete: Promise<boolean> };

/** Puts a served tree into the page as it arrives; its script may already be there or still come. */
async function servedTree(attributes: { selection: string; pointer: boolean }): Promise<Tree> {
  const served = await ssrStaticDocument(html`<lr-tree label="Outline" selection=${attributes.selection} ?pointer-reorderable=${attributes.pointer}>
    <lr-tree-item id="a">Alpha <b>one</b><lr-tree-item id="a1" selected>First <b>one</b></lr-tree-item><lr-tree-item id="a2">Second</lr-tree-item></lr-tree-item>
    <lr-tree-item id="b">Bravo <lr-tree label="Inner"><lr-tree-item id="c">Inner</lr-tree-item></lr-tree></lr-tree-item>
  </lr-tree>`);
  const markup = served.body.getHTML({ shadowRoots: [...served.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []) });
  const parse = (Document as unknown as { parseHTMLUnsafe(html: string): Document }).parseHTMLUnsafe;
  const tree = parse(`<!doctype html><body>${markup}`).querySelector<Tree>('lr-tree')!;
  (await fixture<HTMLElement>('<div></div>')).append(tree);
  return tree;
}

const part = (item: Element, name: string): HTMLElement | null => item.shadowRoot!.querySelector(`[part~="${name}"]`);

// The first case runs before the definitions load, the second after.
for (const attributes of [{ selection: 'single', pointer: false }, { selection: 'multiple', pointer: true }]) {
  it(`a served tree with ${attributes.selection} selection keeps its markup, then opens, places and names its items`, async () => {
    const tree = await servedTree(attributes);
    const get = (id: string): Item => tree.querySelector<Item>(`#${id}`)!;
    const position = (id: string): string => ['level', 'posinset', 'setsize'].map((name) => get(id).getAttribute(`aria-${name}`)).join('/');
    const shown = (id: string): boolean => get(id).getClientRects().length > 0;
    const ids = ['a', 'a1', 'a2', 'b'];
    const rows = ids.map((id) => part(get(id), 'row'));
    expect(rows.every((row) => row !== null), 'every item is served').to.equal(true);
    await import(`/dist/components/${'lr-tree'}.js`);
    const multiple = attributes.selection === 'multiple';
    const has = (name: string, wanted: boolean): boolean => ids.every((id) => (part(get(id), name) !== null) === wanted);
    // Each item corrects its served markup in a task of its own.
    await waitUntil(() => part(get('a'), 'toggle')?.hidden === false && has('checkbox', multiple) && has('reorder-handle', attributes.pointer),
      'every item draws what the server could not know');
    await tree.updateComplete;
    expect(ids.map((id) => part(get(id), 'toggle')!.hidden)).to.deep.equal([false, true, true, true]);
    expect(part(get('a'), 'toggle')!.hasAttribute('data-chevron')).to.equal(true);
    for (const expanded of [true, false, true]) {
      get('a').expanded = expanded;
      await tree.updateComplete;
      await waitUntil(() => shown('a1') === expanded, `the first child is ${expanded ? 'shown' : 'hidden'}`);
    }
    expect(shown('c'), 'a tree inside a label keeps its items').to.equal(true);
    expect(ids.map((id, index) => part(get(id), 'row') === rows[index]), 'the served rows are kept').to.deep.equal([true, true, true, true]);
    expect(ids.map(position)).to.deep.equal(['1/1/2', '2/1/2', '2/2/2', '1/2/2']);
    await waitUntil(() => part(get('a2'), 'row')!.style.getPropertyValue('--lr-tree-depth') === '1', 'the nested items are indented');
    expect(ids.map((id) => part(get(id), 'row')!.style.getPropertyValue('--lr-tree-depth'))).to.deep.equal(['0', '1', '1', '0']);
    expect(part(get('a'), 'item--indeterminate') !== null).to.equal(multiple);
    for (const [id, name] of [['a', 'Alpha two'], ['a1', 'First two']] as const) {
      get(id).querySelector('b')!.textContent = 'two';
      await tree.updateComplete;
      expect(get(id).nodeLabel).to.equal(name);
    }
  });
}

// The fixture fails on a mismatch and when the settled item differs from one rendered in the browser.
for (const [name, template, chevron] of [
  ['closed folder', html`<lr-tree-item label="Folder"><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>`, true],
  ['open folder', html`<lr-tree-item label="Folder" expanded><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>`, true],
  ['slotted label', html`<lr-tree-item label="Fallback" lazy><b>Folder</b></lr-tree-item>`, true],
  ['open folder with a slotted label', html`<lr-tree-item expanded><b>Folder</b><lr-tree-item><b>Child</b></lr-tree-item></lr-tree-item>`, true],
  ['open lazy folder without a label', html`<lr-tree-item expanded lazy></lr-tree-item>`, true],
  ['lazy folder', html`<lr-tree-item label="Folder" lazy></lr-tree-item>`, true],
  ['folder with its own icon', html`<lr-tree-item label="Folder" lazy><i slot="collapse-icon">+</i></lr-tree-item>`, false],
] as const) {
  it(`a served ${name} hydrates and shows its disclosure state`, async () => {
    const item = await ssrFixture<Item>(template);
    await waitUntil(() => part(item, 'toggle')!.hidden === false && part(item, 'toggle')!.hasAttribute('data-chevron') === chevron, 'the toggle is right');
    expect(part(item, 'group') !== null).to.equal(item.expanded);
    const slotted = item.querySelector(':scope > b');
    if (slotted) expect(slotted.getClientRects().length).to.be.greaterThan(0);
    expect(part(item, 'label')!.querySelector('slot') !== null, 'a label slot only for a slotted label').to.equal(slotted !== null);
  });
}

it('a served item in a card in the label of another item stays in the card', async () => {
  await import(`/dist/components/${'lr-card'}.js`);
  const item = await ssrFixture<Item>(html`<lr-tree-item>Outer <lr-card><lr-tree-item id="carded">Inside</lr-tree-item></lr-card></lr-tree-item>`);
  const carded = item.querySelector('#carded')!;
  expect(carded.getAttribute('slot')).to.equal(null);
  expect(carded.getClientRects().length).to.be.greaterThan(0);
});

// No script runs in this document: what it shows is what a visitor sees before hydration.
describe('a served tree before its script runs', () => {
  for (const expanded of [false, true]) {
    it(`shows the labels of ${expanded ? 'an open folder and its' : 'a closed folder without its'} children`, async () => {
      const served = await ssrStaticDocument(html`<lr-tree label="Outline">
        <lr-tree-item ?expanded=${expanded}><b>Slotted</b>
          <lr-tree-item><b>Child</b></lr-tree-item>
        </lr-tree-item>
        <lr-tree-item label="Attribute" ?expanded=${expanded}>
          <lr-tree-item><b>Child</b></lr-tree-item>
        </lr-tree-item>
      </lr-tree>`);
      const [first, second] = [...served.querySelectorAll('lr-tree > lr-tree-item')];
      const box = (element: Element): boolean => element.getClientRects().length > 0;
      expect(box(first!.querySelector(':scope > b')!), 'the slotted label').to.equal(true);
      expect(part(second!, 'label')!.textContent!.trim()).to.equal('Attribute');
      for (const folder of [first!, second!]) {
        const child = folder.querySelector('lr-tree-item')!;
        expect(box(child.querySelector('b')!), 'the child').to.equal(expanded);
        if (expanded) expect(child.getBoundingClientRect().top).to.be.at.least(part(folder, 'row')!.getBoundingClientRect().bottom - 1);
      }
    });
  }
});
