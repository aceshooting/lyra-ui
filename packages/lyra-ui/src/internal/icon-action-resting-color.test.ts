import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../test/wtr-mouse.js';
import '../components/lr-branch-picker.js';
import '../components/lr-chat-message.js';
import '../components/lr-code-block.js';
import '../components/lr-comment-thread.js';
import '../components/lr-conversation-item.js';
import '../components/lr-dialog.js';
import '../components/lr-drawer.js';
import '../components/lr-flow-controls.js';
import '../components/lr-generation-metrics.js';
import '../components/lr-json-viewer.js';
import '../components/lr-markdown.js';
import '../components/lr-message-actions.js';
import '../components/lr-message-feedback.js';
import '../components/lr-org-chart.js';
import '../components/lr-poll-status.js';
import '../components/lr-popover.js';
import '../components/lr-reorder-item.js';
import '../components/lr-reorder-list.js';
import '../components/lr-thread-list.js';
import '../components/lr-toast-item.js';
import '../components/lr-tool-result-dialog.js';
import '../components/lr-tool-select-dialog.js';

interface Case {
  readonly name: string;
  readonly render: () => TemplateResult;
  /** One selector per shadow root, from the component inward. */
  readonly path: readonly string[];
  /** Text for the search field that reveals the button. */
  readonly search?: string;
  /** A button inside the component that reveals the action. */
  readonly reveal?: string;
  /** The component's own hover colour token, which stays ahead of the shared resting colour. */
  readonly token?: string;
}

const cases: readonly Case[] = [
  { name: 'branch picker', render: () => html`<lr-branch-picker count="3" index="1"></lr-branch-picker>`, path: ['[part="next-button"]'] },
  { name: 'chat message', render: () => html`<lr-chat-message collapsible>Text</lr-chat-message>`, path: ['[part="collapse-button"]'] },
  { name: 'comment thread', render: () => html`<lr-comment-thread .comments=${[{ id: 'a', author: 'Ada', body: 'Hello' }]}></lr-comment-thread>`, reveal: '[data-action="reply"]', path: ['.reply-cancel-btn'] },
  { name: 'conversation item', render: () => html`<lr-conversation-item label="Plan"></lr-conversation-item>`, path: ['[part="rename-button"]'] },
  { name: 'generation metrics', render: () => html`<lr-generation-metrics status="running"></lr-generation-metrics>`, path: ['[part="stop-button"]'] },
  { name: 'message feedback', render: () => html`<lr-message-feedback></lr-message-feedback>`, path: ['[part="up-button"]'] },
  { name: 'thread list', render: () => html`<lr-thread-list searchable grouping="none" .threads=${[{ id: 'a', title: 'Plan' }]}></lr-thread-list>`, search: 'Plan', path: ['[part="clear-button"]'] },
  { name: 'message actions', render: () => html`<lr-message-actions .controls=${['edit']}></lr-message-actions>`, path: ['[part~="edit-button"]', 'button'] },
  { name: 'code block', render: () => html`<lr-code-block code="let a = 1;"></lr-code-block>`, path: ['[part~="copy-button"]', 'button'] },
  { name: 'markdown', render: () => html`<lr-markdown code-block-header .withoutSyntaxHighlighting=${true} .content=${'```js\nlet a = 1;\n```'}></lr-markdown>`, path: ['[part="content"]:not([data-fallback]) [part~="code-block-copy"]'], token: '--lr-markdown-code-copy-hover-color' },
  { name: 'flow controls', render: () => html`<lr-flow-controls></lr-flow-controls>`, path: ['[part="fit"]'] },
  { name: 'org chart', render: () => html`<lr-org-chart label="Team" query="Ada" .nodes=${[{ id: 'a', name: 'Ada' }]}></lr-org-chart>`, path: ['[part="search-clear"]'] },
  { name: 'reorder list', render: () => html`<lr-reorder-list><lr-reorder-item value="a">A</lr-reorder-item><lr-reorder-item value="b">B</lr-reorder-item></lr-reorder-list>`, path: ['[part="move-down-button"]', 'button'], token: '--lr-reorder-item-move-button-hover-color' },
  { name: 'JSON viewer toggle', render: () => html`<lr-json-viewer .data=${{ a: { b: 1 } }}></lr-json-viewer>`, path: ['[part="toggle"]'], token: '--lr-json-viewer-toggle-hover-color' },
  { name: 'JSON viewer copy', render: () => html`<lr-json-viewer copyable .data=${{ a: 1 }}></lr-json-viewer>`, path: ['[part="toolbar"] [part="copy-button"]'], token: '--lr-json-viewer-copy-hover-color' },
  { name: 'poll status', render: () => html`<lr-poll-status with-refresh next-in-ms="60000"></lr-poll-status>`, path: ['[part="refresh-button"]'], token: '--lr-poll-status-refresh-hover-color' },
  { name: 'popover', render: () => html`<lr-popover open closable aria-label="Actions"><button slot="trigger">Open</button>Text</lr-popover>`, path: ['[part="close-button"]'] },
  { name: 'toast', render: () => html`<lr-toast-item duration="0">Saved</lr-toast-item>`, path: ['[part="close-button"]'], token: '--lr-toast-close-button-hover-color' },
  { name: 'dialog', render: () => html`<lr-dialog open label="Title">Text</lr-dialog>`, path: ['[part~="close-button"]'], token: '--lr-dialog-close-hover-color' },
  { name: 'drawer', render: () => html`<lr-drawer open label="Title">Text</lr-drawer>`, path: ['[part~="close-button"]'], token: '--lr-drawer-close-hover-color' },
  { name: 'tool result dialog', render: () => html`<lr-tool-result-dialog open></lr-tool-result-dialog>`, path: ['[part="close-button"]'] },
  { name: 'tool select dialog', render: () => html`<lr-tool-select-dialog open .tools=${[{ name: 'python' }]}></lr-tool-select-dialog>`, search: 'python', path: ['[part="search-clear"]'] },
];

const RESTING = 'rgb(1, 2, 3)';
const OWN = 'rgb(4, 5, 6)';

function find(host: HTMLElement, path: readonly string[]): HTMLElement | null {
  let found: HTMLElement | null = host;
  for (const selector of path) found = found?.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
  return found;
}

async function settledColor(button: HTMLElement): Promise<string> {
  await settlePointer();
  await Promise.all(button.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  return getComputedStyle(button).color;
}

describe('icon buttons with a set resting colour', () => {
  afterEach(() => resetMouse());

  for (const { name, render, path, search, reveal, token } of cases) {
    it(`${name} keeps it on hover and press`, async () => {
      const root = await fixture<HTMLElement>(html`<div style="padding: 4rem">${render()}</div>`);
      let host = root.firstElementChild as HTMLElement;
      if (name === 'reorder list') host = host.firstElementChild as HTMLElement;
      host.style.setProperty('--lr-icon-button-color', RESTING);
      if (search) {
        await waitUntil(() => find(host, ['[part="search-input"]']), 'search field');
        const input = find(host, ['[part="search-input"]']) as HTMLInputElement;
        input.value = search;
        input.dispatchEvent(new Event('input'));
      }
      if (reveal) find(host, [reveal])!.click();
      await waitUntil(() => find(host, path), `${name} button`);
      const button = find(host, path)!;
      await hoverUntilMatched(button, `${name} never hovered`);
      expect(await settledColor(button), 'hover').to.equal(RESTING);
      if (token) {
        host.style.setProperty(token, OWN);
        expect(await settledColor(button), token).to.equal(OWN);
        host.style.removeProperty(token);
      }
      await sendMouse({ type: 'down' });
      expect(await settledColor(button), 'press').to.equal(RESTING);
    });
  }
});
