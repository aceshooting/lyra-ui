import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-markdown-core.js';
import type { LyraMarkdownCore } from '../../lr-markdown-core.js';
import { createDiagramFenceRenderer } from './diagram-fence.js';
import { registerDiagramRenderer, unregisterDiagramRenderer } from './diagram-renderer.js';
import type { LyraDiagramViewer } from './diagram-viewer.class.js';

const mermaid = createDiagramFenceRenderer({ label: 'Flow', showToolbar: false });
const diagram = '```mermaid\nflowchart TD\n  A[Start] --> B(End)\n```';
const viewers = (el: Element): LyraDiagramViewer[] => [...el.shadowRoot!.querySelectorAll('[data-lr-fence-output]')]
  .flatMap((output) => [...output.shadowRoot!.querySelectorAll<LyraDiagramViewer>('lr-diagram-viewer')]);
const mount = (content: string): Promise<LyraMarkdownCore> =>
  fixture(html`<lr-markdown-core .content=${content} .fenceRenderers=${{ mermaid }}></lr-markdown-core>`);

describe('createDiagramFenceRenderer', () => {
  afterEach(() => unregisterDiagramRenderer('flowchart'));

  it('shows a closed Mermaid fence in a list as a diagram without leaking viewer events', async () => {
    const leaked: string[] = [];
    const el = await mount(`- step\n\n  ${diagram.replaceAll('\n', '\n  ')}`);
    for (const type of ['lr-load', 'lr-zoom-change', 'lr-render-error']) el.addEventListener(type, () => leaked.push(type));
    await waitUntil(() => viewers(el)[0]?.getSanitizedSvg());
    const [viewer] = viewers(el);
    expect(viewer!.code).to.equal('flowchart TD\n  A[Start] --> B(End)');
    expect([viewer!.label, viewer!.withoutToolbar]).to.deep.equal(['Flow', true]);
    expect(leaked).to.deep.equal([]);
    await expect(el).to.be.accessible();
  });

  it('keeps the code block for unparseable, empty and unclosed fences, without an error', async () => {
    let errors = 0;
    const el = await mount('```mermaid\nnot a diagram\n```\n\n```mermaid\n```\n\n```mermaid\nflowchart TD\n  A --> B');
    el.addEventListener('lr-render-error', () => errors++);
    await mermaid({ language: 'mermaid', source: 'nope', closed: true, host: el });
    await aTimeout(50);
    expect(viewers(el)).to.have.length(0);
    expect(errors).to.equal(0);
    expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="code-block"]')].map((block) => block.hidden)).to.deep.equal([false, false, false]);
  });

  it('shows the source instead of a banner when a later renderer fails', async () => {
    const el = await mount(diagram);
    await waitUntil(() => viewers(el)[0]?.getSanitizedSvg());
    const [viewer] = viewers(el);
    registerDiagramRenderer('flowchart', () => { throw new Error('broken'); });
    await waitUntil(() => viewer!.withSource);
    await viewer!.updateComplete;
    expect(viewer!.shadowRoot!.querySelectorAll('[part="error"]')).to.have.length(0);
    expect(viewer!.shadowRoot!.querySelector('[part="source"]')!.textContent).to.contain('A[Start]');
  });

  it('keeps the code block in an iframe document until that window registers the viewer', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameDoc = iframe.contentDocument!;
      const host = frameDoc.createElement('div');
      frameDoc.body.append(host);
      const show = () => mermaid({
        language: 'mermaid',
        source: 'flowchart TD\n  A[Start] --> B(End)',
        closed: true,
        host,
      });
      expect((await show()) === null, 'an element that never upgrades would be empty').to.equal(true);
      const frameWindow = iframe.contentWindow as Window & typeof globalThis;
      frameWindow.customElements.define('lr-diagram-viewer', class extends frameWindow.HTMLElement {});
      const rendered = await show();
      expect(rendered !== null).to.equal(true);
      const viewer = rendered as LyraDiagramViewer;
      expect(viewer.ownerDocument === frameDoc).to.equal(true);
      expect(viewer.localName).to.equal('lr-diagram-viewer');
      expect(viewer.code).to.equal('flowchart TD\n  A[Start] --> B(End)');
      expect(viewer.format).to.equal('auto');
      expect(viewer.label).to.equal('Flow');
      expect(viewer.withoutToolbar).to.equal(true);
    } finally {
      iframe.remove();
    }
  });
});
