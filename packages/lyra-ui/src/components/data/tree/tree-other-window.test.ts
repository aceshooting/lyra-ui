import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-tree.js';
import type { LyraTree } from '../../lr-tree.js';

const nodes = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}`, label: `${prefix} ${index}` }));

async function frameFixture(): Promise<HTMLIFrameElement> {
  return fixture<HTMLIFrameElement>(html`<iframe title="Other page" style="inline-size:400px;block-size:300px"></iframe>`);
}

describe('lr-tree in another window', () => {
  for (const [form, before, after] of [['nested', 0, 3], ['windowed', 1000, 1000]] as const) {
    it(`names the missing element when it builds ${form} rows in a frame without Lyra`, async () => {
      const tree = await fixture<LyraTree>(html`<lr-tree label="Topics" .data=${nodes(before, 'Old')}></lr-tree>`);
      if (before) await waitUntil(() => tree.querySelector('lr-tree-item'), 'the rows of the page');
      const frame = await frameFixture();
      const warnings = await captureConsoleWarnings(async () => {
        frame.contentDocument!.body.append(tree);
        tree.data = nodes(after, 'New');
        // Rows of a large tree cannot be built there: its update still fails, after the warning.
        await tree.updateComplete.catch(() => undefined);
        tree.remove();
      });
      expect(warnings).to.deep.equal([['<lr-tree-item> elements are not registered in the requested owner document.']]);
    });
  }

  it('shows data of this page when the frame has its own Lyra', async () => {
    const frame = await frameFixture();
    const page = frame.contentDocument!;
    const script = page.createElement('script');
    script.type = 'module';
    script.src = new URL('../../lr-tree.ts', import.meta.url).href;
    await new Promise((resolve, reject) => {
      script.addEventListener('load', resolve);
      script.addEventListener('error', reject);
      page.head.append(script);
    });
    const tree = page.createElement('lr-tree') as LyraTree;
    tree.data = nodes(1000, 'Row');
    page.body.append(tree);
    await waitUntil(() => tree.querySelector('lr-tree-item')?.shadowRoot, 'the rows of the frame');
    expect(tree.querySelector('lr-tree-item')!.item!.label).to.equal('Row 0');
    expect(tree instanceof customElements.get('lr-tree')!, 'the copy of this page').to.equal(false);
  });
});
