import { expect, waitUntil } from '@open-wc/testing';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraMarkdown } from '../../conversation/markdown/markdown.class.js';
import { createDiagramFenceRenderer } from './diagram-fence.js';
import { LyraDiagramViewer } from './diagram-viewer.class.js';

// Nothing here registers an element for the page, so that a registration by the renderer is seen.
it('a diagram fence uses the viewer of its scoped registry and registers nothing for the page', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({ 'lr-markdown': LyraMarkdown });
  const errors: string[] = [];
  const report = console.error;
  console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
  const mounted = (): LyraMarkdown => {
    const markdown = scope.createElement('lr-markdown') as unknown as LyraMarkdown;
    markdown.fenceRenderers = { mermaid: createDiagramFenceRenderer() };
    markdown.content = '```mermaid\ngraph TD\n  A --> B\n```';
    document.body.append(markdown);
    return markdown;
  };
  const viewerIn = (markdown: LyraMarkdown): LyraDiagramViewer | undefined => [...markdown.shadowRoot!.querySelectorAll('[data-lr-fence-output]')]
    .map((output) => output.shadowRoot!.querySelector<LyraDiagramViewer>('lr-diagram-viewer')).find((viewer) => viewer !== null) ?? undefined;
  const viewerErrors = (): string[] => errors.filter((error) => error.includes('<lr-diagram-viewer>'));
  const elements = [mounted(), mounted()];
  try {
    await waitUntil(() => viewerErrors().length > 0, 'the missing viewer is reported');
    await Promise.all(elements.map((element) => element.updateComplete));
    expect(viewerErrors().length).to.equal(1);
    expect(elements[0]!.shadowRoot!.textContent).to.include('graph TD');
    expect(viewerIn(elements[0]!) === undefined).to.equal(true);
    scope.define('lr-diagram-viewer', LyraDiagramViewer);
    const complete = mounted();
    elements.push(complete);
    await waitUntil(() => viewerIn(complete)?.getSanitizedSvg(), 'the diagram is shown');
    expect(viewerIn(complete) instanceof scope.registry.get('lr-diagram-viewer')!).to.equal(true);
    expect(customElements.get('lr-diagram-viewer') === undefined).to.equal(true);
  } finally {
    console.error = report;
    for (const element of elements) element.remove();
  }
});
