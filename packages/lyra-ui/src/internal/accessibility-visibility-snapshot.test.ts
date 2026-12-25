import { expect, fixture, html } from '@open-wc/testing';
import { composedAccessibilityTextResult } from './accessibility-visibility.js';

it('reports existing visibility snapshots without changing bounded text', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div style="display: contents">
      <span id="snapshot-label">Referenced label</span>
      <button aria-labelledby="snapshot-label">Fallback label</button>
      <span hidden>Excluded text</span>
    </div>
  `);
  for (const maxNodes of [0, 1, 8, 64]) {
    const baseline = composedAccessibilityTextResult(root, { maxNodes });
    const observed = new Map<Element, number>();
    const result = composedAccessibilityTextResult(root, {
      maxNodes,
      onElementState: (element) => observed.set(element, (observed.get(element) ?? 0) + 1),
    });
    expect(result.text).to.equal(baseline.text);
    expect(result.visitedNodes).to.equal(baseline.visitedNodes);
    expect(result.truncated).to.equal(baseline.truncated);
    expect(result.truncationReasons).to.deep.equal(baseline.truncationReasons);
    expect([...observed.values()].every((count) => count === 1)).to.equal(true);
    if (maxNodes === 64) {
      expect(result.text.replace(/\s+/g, ' ').trim()).to.equal('Referenced label');
      expect(observed.size).to.be.greaterThan(0);
    }
  }
});
