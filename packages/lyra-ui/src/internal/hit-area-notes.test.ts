import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-span-waterfall.js';
import '../components/lr-tree.js';
import '../components/lr-color-picker.js';
import '../components/lr-gantt.js';

const spans = [{ id: 's', name: 'Span', startMs: 0, endMs: 10, status: 'ok' }];
const tasks = [{ id: 't', label: 'Task', start: '2026-03-02', end: '2026-03-04' }];
const cases = {
  'lr-span-waterfall': html`<lr-span-waterfall .spans=${spans}></lr-span-waterfall>`,
  'lr-tree': html`<lr-tree label="Rows" .data=${[{ id: 'a', label: 'A', children: [{ id: 'b', label: 'B' }] }]}></lr-tree>`,
  'lr-color-picker': html`<lr-color-picker inline label="Color" .swatches=${['#f00', '#0f0']}></lr-color-picker>`,
  'lr-gantt': html`<div style="inline-size:60rem"><lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt></div>`,
};

/** Contributor notes for the hit-area check belong in the source, not in the page. */
for (const [name, template] of Object.entries(cases)) {
  it(`${name} renders no hit-area note`, async () => {
    const host = await fixture<HTMLElement>(template);
    const element = host.matches(name) ? host : host.querySelector<HTMLElement>(name)!;
    await (element as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
    const roots = [element, ...element.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []);
    expect(roots.length).to.be.greaterThan(0);
    const notes: string[] = [];
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
      while (walker.nextNode()) if (walker.currentNode.nodeValue!.includes('hit-area')) notes.push(walker.currentNode.nodeValue!);
    }
    expect(notes).to.deep.equal([]);
  });
}
