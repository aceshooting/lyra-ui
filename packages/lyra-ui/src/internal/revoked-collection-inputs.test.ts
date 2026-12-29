import { expect, fixture } from '@open-wc/testing';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import type { LitElement } from 'lit';
import { tag } from './prefix.js';
import { collectionTruncationWarningKey } from './collection-snapshot.js';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import '../components/lr-graph-query-builder.js';
import '../components/lr-mention-popover.js';
import '../components/lr-widget.js';
import '../components/lr-tree.js';
import '../components/lr-source-picker.js';
import '../components/lr-provenance-panel.js';
import '../components/lr-eval-dataset.js';
import '../components/lr-flow-canvas.js';
import '../components/lr-transcript-minimap.js';

function revoked<T extends object>(target: T): T {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

const cases: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['graph-query-builder', ['relationshipTypeOptions', 'nodeTypeOptions', 'savedQueries']],
  ['mention-popover', ['items']],
  ['widget', ['views']],
  ['tree', ['data']],
  ['source-picker', ['sources', 'selectedSourceIds']],
  ['provenance-panel', ['types']],
  ['eval-dataset', ['examples', 'exportFormats']],
  ['flow-canvas', ['nodes', 'edges']],
  ['transcript-minimap', ['items']],
];

for (const [name, properties] of cases) {
  it(`treats revoked collections and records as invalid input on lr-${name}`, async () => {
    const element = await fixture<LitElement>(staticHtml`<${unsafeStatic(tag(name))} aria-label="Probe"></${unsafeStatic(tag(name))}>`);
    const host = element as unknown as Record<string, unknown>;
    for (const property of properties) {
      expect(property in element, property).to.be.true;
      expectDevWarning(collectionTruncationWarningKey(element.localName, property));
      const invalidRecord = revoked({});
      for (const value of [revoked([]), [invalidRecord]]) {
        host[property] = value;
        await element.updateComplete;
        const result = host[property];
        expect(result === value, property).to.be.false;
        if (name === 'eval-dataset' && property === 'examples') {
          // Examples preserve record identity for opaque metadata; malformed rows stay out of the grid.
          const grid = element.shadowRoot!.querySelector<HTMLElement & { rows: readonly unknown[] }>('[part="grid"]')!;
          expect(grid.rows.length).to.equal(0);
        } else if (Array.isArray(result)) {
          expect(result.includes(invalidRecord), property).to.be.false;
        }
        host[property] = [];
        await element.updateComplete;
        expect((host[property] as unknown[]).length, property).to.equal(0);
      }
    }
  });
}
