import { expect, waitUntil } from '@open-wc/testing';
import '../components/lr-virtual-list.js';
import '../components/lr-dropdown.js';
import '../components/lr-menu-item.js';
import '../components/lr-tool-call-block.js';
import '../components/lr-tool-call-chip.js';
import { createScopedRegistry, supportsScopedRegistries, type LyraScopedAcceptedConstructor } from '../utilities/scoped-registry.js';
import { LyraMessageParts } from '../components/conversation/message-parts/message-parts.class.js';
import { LyraIconButton } from '../components/forms/icon-button/icon-button.class.js';
import { LyraAttachmentTrigger } from '../components/media/attachment-trigger/attachment-trigger.class.js';
import { LyraDiffView } from '../components/utility/diff-view/diff-view.class.js';
import { LyraJsonViewer } from '../components/utility/json-viewer/json-viewer.class.js';
import { LyraXmlViewer } from '../components/viewers/xml-viewer/xml-viewer.class.js';
import { LyraSpreadsheetViewer } from '../components/viewers/spreadsheet-viewer/spreadsheet-viewer.class.js';
import type { LyraElement } from './lyra-element.js';

/** The page defines the optional parts, the scope of the component does not. */
async function inScope(Class: LyraScopedAcceptedConstructor, props: object, check: (el: LyraElement) => Promise<void>): Promise<void> {
  const el = createScopedRegistry({ 'lr-host': Class, 'lr-icon-button': LyraIconButton }).createElement('lr-host') as LyraElement;
  try {
    Object.assign(el, props);
    document.body.append(el);
    await el.updateComplete;
    await check(el);
  } finally { el.remove(); }
}

describe('a scope that lacks parts which the page defines', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  it('renders long JSON and XML documents and comparisons without the list', async () => {
    const rows = Array.from({ length: 400 }, (_, i) => i);
    await inScope(LyraJsonViewer, { data: rows, expandDepth: 2, maxHeight: '200px' }, async (el) => {
      await el.updateComplete;
      expect(el.shadowRoot!.textContent).to.include('399');
    });
    await inScope(LyraXmlViewer, { xml: `<a>${rows.map((i) => `<b>row ${i}</b>`).join('')}</a>`, expandDepth: 5, maxHeight: '200px' }, async (el) => {
      await waitUntil(() => el.shadowRoot!.textContent!.includes('row 399'), 'all rows render');
    });
    await inScope(LyraDiffView, { oldText: '', newText: Array.from({ length: 1500 }, (_, i) => `line ${i}`).join('\n') }, async (el) => {
      await el.updateComplete;
      expect(el.shadowRoot!.textContent).to.include('line 1499');
    });
  });

  it('reports a spreadsheet that it cannot show', async () => {
    const errors: string[] = [];
    const src = URL.createObjectURL(new Blob(['name,count\none,1\n'], { type: 'text/csv' }));
    try {
      await inScope(LyraSpreadsheetViewer, { src, name: 'book.csv' }, async (el) => {
        el.addEventListener('lr-render-error', (event) => errors.push(String((event as CustomEvent<{ error: unknown }>).detail.error)));
        await waitUntil(() => errors.length > 0, 'the failure is reported');
        await el.updateComplete;
        expect(errors[0]).to.include('lr-virtual-list');
        expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
      });
    } finally { URL.revokeObjectURL(src); }
  });

  it('keeps the attachment trigger and shows the notice for its menu', () => inScope(LyraAttachmentTrigger, { capabilities: ['files', 'camera'] }, async (el) => {
    el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]'), 'the notice is shown');
    expect(el.shadowRoot!.querySelectorAll('[part="menu-trigger"]').length).to.equal(1);
  }));

  it('keeps the other parts of a message when a tool renderer is missing', () => inScope(LyraMessageParts, { contentMode: 'plain', toolDisplay: 'block', parts: [
    { id: 'call', type: 'tool-call', invocation: { id: 'one', name: 'search', args: {}, status: 'running' } },
    { id: 'answer', type: 'text', text: 'Answer' },
  ] }, async (el) => {
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.include('Answer');
    expect(el.shadowRoot!.querySelectorAll('lr-tool-call-block, lr-tool-call-chip').length).to.equal(0);
  }));
});
