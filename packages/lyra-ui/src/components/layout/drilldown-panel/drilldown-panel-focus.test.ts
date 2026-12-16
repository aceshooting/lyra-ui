import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-drilldown-panel.js';
import '../../lr-source-card.js';
import '../../lr-entity-card.js';
import type { LyraDrilldownNode, LyraDrilldownPanel } from '../../lr-drilldown-panel.js';

const evidence = [{ evidenceId: 'e1', title: 'report.pdf', excerpt: 'Excerpt' }];
const entities = [{ entityId: 'p1', label: 'Marie', type: 'person' }];
const documents = [{ documentId: 'd1', name: 'notes.txt', mimeType: 'text/plain' }];
const both: LyraDrilldownNode = { nodeId: 'root', label: 'Root', evidence, entities };

async function settle(el: LyraDrilldownPanel): Promise<void> {
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
}
async function panelWithFocusedTab(panel: string): Promise<LyraDrilldownPanel> {
  const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[both]}></lr-drilldown-panel>`);
  await settle(el);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>(`lr-tab[panel="${panel}"]`)!);
  return el;
}
const focusedPart = (el: LyraDrilldownPanel): string | null | undefined =>
  (el.shadowRoot!.activeElement as HTMLElement | null)?.closest('[part]')?.getAttribute('part');

describe('lr-drilldown-panel focus after its focused region changes', () => {
  it('moves focus to the remaining tabs when the focused tab goes away', async () => {
    const el = await panelWithFocusedTab('entities');
    el.path = [both, { nodeId: 'child', label: 'Child', evidence, documents }];
    const focusedTab = (): string | null | undefined =>
      el.shadowRoot!.activeElement?.shadowRoot?.activeElement?.querySelector('slot')?.name;
    await waitUntil(() => focusedTab() === 'evidence-tab', 'the first remaining tab takes focus');
    expect(focusedPart(el)).to.equal('tabs');
  });

  it('moves focus into the content when the tabs themselves go away', async () => {
    const el = await panelWithFocusedTab('entities');
    el.path = [both, { nodeId: 'single', label: 'Single', entities }];
    await waitUntil(() => el.shadowRoot!.activeElement?.localName === 'lr-entity-card', 'focus lands in the only category');
    expect(el.matches(':focus-within')).to.equal(true);
  });

  it('moves focus to the panel surface when the new level has nothing to focus', async () => {
    const el = await panelWithFocusedTab('evidence');
    el.path = [both, { nodeId: 'empty', label: 'Empty' }];
    await waitUntil(() => focusedPart(el) === 'base', 'the panel surface takes focus');
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  });

  it('ignores a second page request in the same task as the first', async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ entityId: `p${index}`, label: `Person ${index}` }));
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[{ nodeId: 'many', label: 'Many', entities: many }]}></lr-drilldown-panel>`);
    await settle(el);
    const summary = (): string => el.shadowRoot!.querySelector('[part="pagination-summary"]')!.textContent!.trim();
    const before = summary();
    const next = el.shadowRoot!.querySelector<HTMLElement>('[part="next-button"]')!;
    next.click();
    next.click();
    await settle(el);
    const after = summary();
    expect(after).to.not.equal(before);
    expect(el.shadowRoot!.querySelector('lr-button[part="next-button"]')!.hasAttribute('disabled')).to.equal(true);
    next.click();
    await settle(el);
    expect(summary()).to.equal(after);
  });
});
