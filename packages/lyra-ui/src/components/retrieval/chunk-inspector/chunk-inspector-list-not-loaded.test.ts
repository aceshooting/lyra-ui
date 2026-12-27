import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-chunk-inspector.js';
import type { LyraChunkInspector } from '../../lr-chunk-inspector.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

it('takes an arrow key on a row while its list is an element without code', async () => {
  // An entry without loaders leaves the list to the application.
  defineLazyChildren('chunk-inspector', {});
  const chunks = Array.from({ length: 3 }, (_, index) => ({ id: `c${index}`, text: `Text ${index}`, sourceId: 's', score: 1 - index / 10 }));
  await captureConsoleWarnings(async () => {
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector virtualize-at="1" .chunks=${chunks}></lr-chunk-inspector>`);
    expect(el.shadowRoot!.querySelector('lr-virtual-list:not(:defined)') !== null, 'precondition').to.equal(true);
    const handler = el as unknown as { onChunkActionKey(event: KeyboardEvent, index: number, action: string): void };
    const row = document.createElement('button');
    let error: unknown;
    row.addEventListener('keydown', (event) => {
      try { handler.onChunkActionKey(event, 0, 'open-button'); } catch (caught) { error = caught; }
    });
    const key = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    row.dispatchEvent(key);
    expect([error, key.defaultPrevented]).to.deep.equal([undefined, true]);
  });
});
