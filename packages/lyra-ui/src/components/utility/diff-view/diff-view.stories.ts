import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-diff-view.js';

const meta: Meta = {
  title: 'DiffView',
  component: 'lr-diff-view',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A real two-string line diff (LCS-aligned), rendered as interleaved unified-diff output. A one-line change inside a longer block renders as one red/green pair near the change, not every old line followed by every new line. Unsupported `layout` values normalize to reflected `unified`.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const oldText = `function greet(name) {
  const trimmed = name.trim();
  return "Hello, " + trimmed;
}`;

const newText = `function greet(name) {
  const trimmed = name.trim();
  return \`Hello, \${trimmed}!\`;
}`;

export const Default: Story = {
  name: 'One-line change inside a longer block',
  render: () => html`<lr-diff-view .oldText=${oldText} .newText=${newText} style="max-width: 32rem;"></lr-diff-view>`,
};

export const Copyable: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The button remains in its resting state until the Clipboard API settles. A fulfilled write emits the frozen success-only `lr-copy` outcome. Rejections show and announce the localized failure state and emit the frozen detailed `lr-copy-error` outcome.',
      },
    },
  },
  render: () => html`
    <lr-diff-view copyable .oldText=${oldText} .newText=${newText} style="max-width: 32rem;"></lr-diff-view>
  `,
};

/** Only the lines near the viewport are mounted while the page scrolls. */
export const PageWindowing: Story = {
  render: () => {
    const lines = Array.from({ length: 1000 }, (_, index) => `line ${index}`);
    return html`<lr-diff-view
      with-windowing
      .oldText=${lines.join('\n')}
      .newText=${lines.map((line, index) => (index % 10 ? line : `${line} changed`)).join('\n')}
    ></lr-diff-view>`;
  },
};

export const Split: Story = {
  render: () => html`<lr-diff-view layout="split" .oldText=${oldText} .newText=${newText} style="max-width: 40rem;"></lr-diff-view>`,
};

export const SplitNarrow: Story = {
  render: () =>
    html`<div style="max-width: 320px;">
      <lr-diff-view
        layout="split"
        .oldText=${'function add(a, b) {\n  return a + b;\n}'}
        .newText=${'function add(a, b, c) {\n  return a + b + c;\n}'}
      ></lr-diff-view>
    </div>`,
};

export const Highlights: Story = {
  name: 'Host-supplied highlights and search',
  parameters: {
    docs: {
      description: {
        story:
          'A `line-range` `highlights` entry addresses the 0-based index into the rendered diff\'s own op sequence, not an old/new source line number. The covered line tints by `tone` and gains a focusable `line-highlight-action` button; `activeHighlightId` outlines it. Call `search()`/`searchNext()`/`searchPrevious()`/`scrollToAnchor()` on the element to try the shared viewer-family navigation surface -- both auto-expand any `contextLines` fold hiding the target.',
      },
    },
  },
  render: () => html`
    <lr-diff-view
      .oldText=${oldText}
      .newText=${newText}
      active-highlight-id="trimmed"
      .highlights=${[{ id: 'trimmed', anchor: { kind: 'line-range', start: 1 }, tone: 'success', label: 'Trimmed input' }]}
      style="max-width: 32rem;"
      @lr-highlight-activate=${(event: CustomEvent) => console.info('Highlight activated', event.detail)}
      @lr-search-change=${(event: CustomEvent) => console.info('Search state', event.detail)}
    ></lr-diff-view>
  `,
};

export const EmptyDocument: Story = {
  name: 'Empty document against one added line',
  parameters: {
    docs: {
      description: {
        story: 'An empty document has zero logical lines, so this renders exactly one addition with no phantom blank row.',
      },
    },
  },
  render: () => html`<lr-diff-view .oldText=${''} .newText=${'created'} copyable></lr-diff-view>`,
};

export const HighlightLimit: Story = {
  render: () => html`<lr-diff-view language="json" .oldText=${'// long readable source\n'.repeat(400)} .newText=${'// long readable source\n'.repeat(400) + 'changed'} max-height="12rem"></lr-diff-view>`,
};

export const RenderLimit: Story = {
  render: () => html`<lr-diff-view .maxLines=${Infinity} .oldText=${'line\n'.repeat(10001)} .newText=${'line\n'.repeat(10001)}></lr-diff-view>`,
};

export const LazyGrammar: Story = {
  render: () => html`<lr-diff-view language="json" .languageLoaders=${{ json: () => import('shiki/langs/json.mjs') }} .oldText=${'{"value":1}'} .newText=${'{"value":2}'}></lr-diff-view>`,
};
