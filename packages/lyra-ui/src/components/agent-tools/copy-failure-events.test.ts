import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../lr-code-block.js';
import '../lr-context-inspector.js';
import '../lr-terminal.js';
import '../lr-tool-result-view.js';
import { withClipboard } from '../../../test/clipboard.js';

const rejecting = { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) };

/** The first native button inside `root`, through composed controls. */
function nativeButton(root: Element): HTMLButtonElement {
  if (root instanceof HTMLButtonElement) return root;
  const next = root.shadowRoot!.querySelector('[part~="base"], button')!;
  return nativeButton(next instanceof HTMLButtonElement || next.shadowRoot ? next : next.querySelector('button')!);
}

const cases: { name: string; template: TemplateResult; button: string; events: string[] }[] = [
  {
    name: 'lr-context-inspector',
    template: html`<lr-context-inspector .segments=${[{ id: 'a', label: 'A', text: 'a', tokens: 1 }]}></lr-context-inspector>`,
    button: 'lr-copy-button',
    events: ['lr-copy-error'],
  },
  {
    name: 'lr-tool-result-view',
    template: html`<lr-tool-result-view tool-name="none" fallback="text" copyable .result=${'text'}></lr-tool-result-view>`,
    button: 'lr-copy-button',
    events: ['lr-copy-error'],
  },
  { name: 'lr-terminal', template: html`<lr-terminal .content=${'line'}></lr-terminal>`, button: '[part~="copy-button"]', events: ['lr-copy-error'] },
  // Mirrors the upstream copy control, whose failure event is the generic one.
  { name: 'lr-code-block', template: html`<lr-code-block code="a"></lr-code-block>`, button: '[part~="copy-button"]', events: ['lr-error', 'lr-copy-error'] },
];

for (const { name, template, button, events } of cases) {
  it(`${name} reports a failed copy to its ancestors as ${events.join(' then ')}`, async () => {
    const parent = await fixture<HTMLElement>(html`<div>${template}</div>`);
    const el = parent.querySelector(name)!;
    const captured: string[] = [];
    const bubbled: string[] = [];
    for (const type of ['lr-error', 'lr-copy-error']) {
      parent.addEventListener(type, () => captured.push(type), true);
      parent.addEventListener(type, () => bubbled.push(type));
    }
    const control = el.shadowRoot!.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>(button)!;
    // Some hosts register their copy control on first render, so it can upgrade after them.
    await waitUntil(() => control.localName === 'button' || control.shadowRoot?.querySelector('[part~="base"], button'));
    await control.updateComplete;
    await withClipboard(rejecting, async () => {
      const failed = oneEvent(parent, 'lr-copy-error');
      nativeButton(control).click();
      await failed;
    });
    expect(captured, 'capture').to.deep.equal(events);
    expect(bubbled, 'bubble').to.deep.equal(events);
  });
}
