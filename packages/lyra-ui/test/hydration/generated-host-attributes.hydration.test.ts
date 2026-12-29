import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { TemplateResult } from 'lit';

type Host = HTMLElement & { requestUpdate(): void; updateComplete: Promise<unknown> };
const semantics = (el: Host): (string | null)[] => [el.getAttribute('role'), el.getAttribute('aria-label')];

/** Served markup, a change after hydration, and the role and name before and after it. */
const CASES: [string, TemplateResult, (el: Host) => void, (string | null)[], (string | null)[]][] = [
  ['the visualizer follows its state', html`<lr-audio-visualizer></lr-audio-visualizer>`, (el) => Object.assign(el, { state: 'listening' }),
    ['img', 'Voice activity: Idle'], ['img', 'Voice activity: Listening']],
  ['the visualizer drops its role with its label', html`<lr-audio-visualizer label="Voice"></lr-audio-visualizer>`, (el) => Object.assign(el, { label: '' }),
    ['img', 'Voice'], ['presentation', '']],
  ['the visualizer keeps authored semantics', html`<lr-audio-visualizer role="group" aria-label="Voice activity: Idle"></lr-audio-visualizer>`, (el) => Object.assign(el, { state: 'listening' }),
    ['group', 'Voice activity: Idle'], ['group', 'Voice activity: Idle']],
  ['the graph drops its role with its name', html`<lr-graph aria-label="Links"></lr-graph>`, (el) => el.removeAttribute('aria-label'),
    ['group', 'Links'], [null, null]],
  ['the graph keeps an authored role', html`<lr-graph role="group" aria-label="Links"></lr-graph>`, (el) => el.removeAttribute('aria-label'),
    ['group', 'Links'], ['group', null]],
  ['the typing indicator follows its label', html`<lr-typing-indicator></lr-typing-indicator>`, (el) => Object.assign(el, { label: 'Writing' }),
    ['status', 'Thinking…'], ['status', 'Writing']],
  ['the typing indicator keeps an authored name', html`<lr-typing-indicator aria-label="Thinking…"></lr-typing-indicator>`, (el) => Object.assign(el, { label: 'Writing' }),
    ['status', 'Thinking…'], ['status', 'Thinking…']],
];

for (const [name, markup, change, served, after] of CASES) {
  it(`${name} after hydration`, async () => {
    const el = await ssrFixture<Host>(markup, { skipClientRenderComparison: 'the size of a drawn canvas depends on when it was first drawn' });
    expect(semantics(el)).to.deep.equal(served);
    change(el);
    el.requestUpdate();
    await el.updateComplete;
    expect(semantics(el)).to.deep.equal(after);
    expect(el.getAttributeNames().filter((attribute) => attribute.startsWith('data-lr-generated'))).to.deep.equal([]);
  });
}
