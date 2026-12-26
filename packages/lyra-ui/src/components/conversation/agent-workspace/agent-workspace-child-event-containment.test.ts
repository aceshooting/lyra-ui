import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-agent-workspace.js';
import '../../lr-prompt-queue.js';
import '../../lr-retrieval-results.js';
import type { LyraAgentWorkspace } from '../../lr-agent-workspace.js';
import type { LyraPromptQueue } from '../../lr-prompt-queue.js';
import type { LyraRetrievalResults } from '../../lr-retrieval-results.js';

function recordEvents(target: EventTarget, names: readonly string[]): string[] {
  const seen: string[] = [];
  for (const name of names) {
    target.addEventListener(name, () => { seen.push(name); });
  }
  return seen;
}

describe('residual shadow child event containment', () => {
  it('installs lr-agent-workspace child event containment in createRenderRoot and stops focus/blur/lr-invalid', async () => {
    const el = document.createElement('lr-agent-workspace') as LyraAgentWorkspace;
    document.body.append(el);
    try {
      const leaked = recordEvents(el, ['focus', 'blur', 'lr-invalid', 'input', 'change', 'lr-change']);
      // Containment must already be installed synchronously on createRenderRoot(), before firstUpdated().
      const probe = document.createElement('div');
      el.shadowRoot!.append(probe);
      for (const name of ['focus', 'blur', 'lr-invalid', 'input', 'change', 'lr-change']) {
        probe.dispatchEvent(new Event(name, { bubbles: true, composed: true }));
      }
      probe.remove();
      expect(leaked).to.deep.equal([]);

      await el.updateComplete;
      const composer = el.shadowRoot!.querySelector<HTMLElement>('lr-chat-composer')!;
      composer.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
      composer.dispatchEvent(new FocusEvent('blur', { bubbles: true, composed: true }));
      composer.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, composed: true, cancelable: true }));
      expect(leaked).to.deep.equal([]);
    } finally {
      el.remove();
    }
  });

  it('contains lr-invalid, lr-change-request, lr-input-settled, lr-clear, focus, and blur inside lr-prompt-queue', async () => {
    const el = await fixture<LyraPromptQueue>(html`
      <lr-prompt-queue .items=${[{ id: 'q1', value: 'First queued prompt' }]}></lr-prompt-queue>
    `);
    await el.updateComplete;
    const leaked = recordEvents(el, [
      'input', 'change', 'lr-change', 'lr-change-request', 'lr-input-settled', 'lr-clear', 'lr-invalid', 'focus', 'blur',
    ]);
    const editor = el.shadowRoot!.querySelector<HTMLElement>('lr-textarea')!;
    const action = el.shadowRoot!.querySelector<HTMLElement>('lr-button')!;
    for (const name of ['input', 'change', 'lr-change', 'lr-change-request', 'lr-input-settled', 'lr-clear', 'lr-invalid']) {
      editor.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, cancelable: true }));
    }
    editor.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
    editor.dispatchEvent(new FocusEvent('blur', { bubbles: true, composed: true }));
    action.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, composed: true, cancelable: true }));
    expect(leaked).to.deep.equal([]);
  });

  it('contains focus, blur, and lr-invalid from per-row lr-checkbox in lr-retrieval-results', async () => {
    const el = await fixture<LyraRetrievalResults>(html`
      <lr-retrieval-results
        .chunks=${[{ id: 'c1', text: 'Evidence snippet', score: 0.9, source: { id: 's1', name: 'Guide' } }]}
      ></lr-retrieval-results>
    `);
    await el.updateComplete;
    const leaked = recordEvents(el, [
      'input', 'lr-input', 'change', 'lr-change', 'lr-change-request', 'lr-invalid', 'focus', 'blur',
    ]);
    const checkbox = el.shadowRoot!.querySelector<HTMLElement>('lr-checkbox[part="select"]')!;
    checkbox.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
    checkbox.dispatchEvent(new FocusEvent('blur', { bubbles: true, composed: true }));
    checkbox.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, composed: true, cancelable: true }));
    expect(leaked).to.deep.equal([]);
  });
});
