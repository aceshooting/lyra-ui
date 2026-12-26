import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { ChatMessage } from '../../../ai/types.js';
import '../../lr-agent-workspace.js';
import type { LyraAgentWorkspace } from './agent-workspace.class.js';

let sequence = 0;
const beacon = (): string => `https://example.invalid/workspace-image-${++sequence}-${Date.now()}.png`;
const requested = (url: string): boolean => performance.getEntriesByName(url).length > 0;

/** Every element below `root`, through open shadow roots. */
function deep(root: ParentNode): Element[] {
  return [...root.querySelectorAll('*')].flatMap((element) =>
    [element, ...(element.shadowRoot ? deep(element.shadowRoot) : [])]);
}
const images = (el: Element): number => deep(el.shadowRoot!).filter((node) =>
  node.localName === 'img' || node.localName === 'image' || node.hasAttribute('background')).length;
const texts = (el: Element): string => deep(el.shadowRoot!).map((node) => node.shadowRoot?.textContent ?? '').join(' ');

/** One message for each way in which a built-in message can show an image. */
function hostile(): { messages: ChatMessage[]; urls: string[] } {
  const urls = Array.from({ length: 8 }, beacon);
  return {
    urls,
    messages: [
      { id: 'text', role: 'assistant', text: `text ![legacy alt](${urls[0]}) end` },
      { id: 'raw', role: 'assistant', text: `<p>raw <img src="${urls[1]}" alt="raw alt"> end</p>\n\n<table background="${urls[2]}"><tr><td background="${urls[3]}">cell</td></tr></table>` },
      { id: 'svg', role: 'assistant', text: `<p>svg <svg width="9" height="9"><rect width="9" height="9" mask="url(${urls[4]})"></rect></svg> end</p>` },
      { id: 'parts', role: 'assistant', parts: [
        { id: 'a', type: 'reasoning', collapsed: false, text: `![reasoning alt](${urls[5]})` },
        { id: 'b', type: 'text', text: `![part alt](${urls[6]})` },
        { id: 'c', type: 'data', widget: { type: 'image', props: { src: urls[7]!, filename: 'widget.png' } } },
      ] },
    ],
  };
}

const settled = (el: Element): Promise<void> => waitUntil(() => {
  const text = texts(el);
  return ['legacy alt', 'raw alt', 'cell', 'svg', 'reasoning alt', 'part alt', 'widget.png'].every((part) => text.includes(part));
}, 'messages without images', { timeout: 5000 });

it('loads no image from a message by default, whatever form it takes', async () => {
  const { messages, urls } = hostile();
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace .messages=${messages}></lr-agent-workspace>`);
  expect(el.withoutImages).to.equal(true);
  await settled(el);
  expect(images(el)).to.equal(0);
  expect(deep(el.shadowRoot!).filter((node) => node.hasAttribute('mask')).length).to.equal(0);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(urls.filter(requested)).to.deep.equal([]);
});

it('loads images with without-images="false" and stops when the property returns to true', async () => {
  const src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  const messages: ChatMessage[] = [
    { id: 'text', role: 'assistant', text: `![legacy](${src})` },
    { id: 'parts', role: 'assistant', parts: [{ id: 'b', type: 'text', text: `![part](${src})` }] },
  ];
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace without-images="false" .messages=${messages}></lr-agent-workspace>`);
  expect(el.withoutImages).to.equal(false);
  await waitUntil(() => images(el) === 2, 'images for trusted messages', { timeout: 5000 });
  el.withoutImages = true;
  await waitUntil(() => images(el) === 0, 'images removed');
});
