import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { attachMentionTrigger } from '../../lr-mention-popover.js';
import { ref } from 'lit/directives/ref.js';
import type { LyraMentionItem, LyraMentionPopover } from '../../lr-mention-popover.js';

const meta: Meta = {
  title: 'MentionPopover',
  component: 'lr-mention-popover',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

const PEOPLE: LyraMentionItem[] = [
  { suggestionId: 'alice', label: 'Alice Johansson', description: 'Product design', icon: '👩‍🎨' },
  { suggestionId: 'bob', label: 'Bob Nakamura', description: 'Backend engineering', icon: '🧑‍💻' },
  { suggestionId: 'carol', label: 'Carol Ibarra', description: 'Solar ops', icon: '🧑‍🔧' },
  { suggestionId: 'dan', label: 'Dan Petrov', description: 'Customer success', icon: '🧑‍💼' },
];

const COMMANDS: LyraMentionItem[] = [
  { suggestionId: 'summarize', label: '/summarize', description: 'Summarize this conversation' },
  { suggestionId: 'explain', label: '/explain', description: 'Explain the last response in more detail' },
  { suggestionId: 'retry', label: '/retry', description: 'Regenerate the last response' },
];

// This component has no anchor of its own -- place() needs a real element to
// measure -- so every "static" story below renders a small marker box the
// popover anchors under (mimicking wherever a trigger character would sit in
// a real textarea) and wires `.anchor`/`.open` imperatively after mount,
// exactly like a host application would in response to its own '@'/'/'
// detection. See LiveComposerIntegration below for a real textarea.
function staticDemo(
  id: string,
  items: LyraMentionItem[],
  props: Partial<LyraMentionPopover> = {},
  maxWidth = '28rem',
) {
  setTimeout(() => {
    const container = document.getElementById(id);
    const anchor = container?.querySelector<HTMLElement>('.demo-anchor');
    const popover = container?.querySelector<LyraMentionPopover>('.demo-popover');
    if (!anchor || !popover) return;
    Object.assign(popover, props);
    popover.anchor = anchor;
    popover.items = items;
    popover.open = true;
  }, 0);
  return html`
    <div id=${id} style="max-width: ${maxWidth};">
      <span class="demo-anchor" style="display: inline-block;">@</span>
      <lr-mention-popover class="demo-popover"></lr-mention-popover>
    </div>
  `;
}

export const Default: Story = {
  render: () => staticDemo('mention-demo-default', PEOPLE),
};

/** `icon` is an opaque literal string (an emoji here) — same convention as `<lr-tool-select-dialog>`'s own `icon`. */
export const WithIcons: Story = {
  render: () => staticDemo('mention-demo-icons', PEOPLE),
};

/** No `description`/`icon` set on any candidate — those parts simply don't render per row. */
export const CommandsWithoutIcons: Story = {
  render: () => staticDemo('mention-demo-commands', COMMANDS, { label: 'Slash commands' }),
};

export const FilteredByQuery: Story = {
  parameters: { docs: { description: { story: 'Removing the query attribute restores the unfiltered list; an explicitly empty query also leaves every item available.' } } },
  render: () => staticDemo('mention-demo-filtered', PEOPLE, { query: 'ba' }),
};

export const NoMatches: Story = {
  render: () => staticDemo('mention-demo-empty', PEOPLE, { query: 'zzz', emptyText: 'No teammates match “zzz”' }),
};

export const ManyMatches: Story = {
  parameters: { docs: { description: { story: 'The full filtered set remains available to the host; the popup offers fifty navigable suggestions and describes the remaining count.' } } },
  render: () => staticDemo('mention-demo-many', Array.from({ length: 55 }, (_, index) => ({
    suggestionId: `person-${index}`,
    label: `Person ${index + 1}`,
  }))),
};

/** An item can be marked `disabled`, rendering it as a genuinely non-actionable row: no selection
 *  by click or keyboard, and ArrowDown/ArrowUp highlighting steps past it instead of landing on
 *  it -- including the default pre-highlighted first row. */
export const DisabledItem: Story = {
  render: () =>
    staticDemo('mention-demo-disabled', [
      PEOPLE[0]!,
      { ...PEOPLE[1]!, disabled: true, description: 'Out of office' },
      PEOPLE[2]!,
    ]),
};

export const NarrowLongContent: Story = {
  render: () =>
    staticDemo(
      'mention-demo-narrow-long',
      [
        {
          suggestionId: 'long',
          label: 'Avery-With-An-Exceptionally-Long-Unbroken-Display-Name',
          description: 'A-description-without-natural-breakpoints-that-must-not-expand-the-popover-inline-axis',
        },
      ],
      {},
      '20rem',
    ),
};

/**
 * Typing `@` in a real `<textarea>` opens the popover at the caret, and choosing a person replaces the
 * trigger and query. `attachMentionTrigger()` does the wiring and checks the text and caret again
 * before it inserts.
 */
export const LiveComposerIntegration: Story = {
  parameters: { docs: { description: { story: 'Composing events, including the legacy keyCode 229 signal, remain available to the input method without moving, choosing, or closing a suggestion.' } } },
  render: () => {
    let dispose: (() => void) | undefined;
    return html`
      <div ${ref(wrapper => {
        dispose?.();
        if (!wrapper) return;
        dispose = attachMentionTrigger(
          wrapper.querySelector('textarea')!,
          wrapper.querySelector('lr-mention-popover')!,
          [{ trigger: '@', wordStart: true, items: PEOPLE }],
        );
      })} style="max-width: 28rem; font-family: system-ui, sans-serif;">
        <p style="font-size: 0.875rem; margin-bottom: 0.5rem;">
          Type <code>@</code> followed by a name in the box below.
        </p>
        <textarea
          aria-label="Message"
          rows="3"
          style="width: 100%; box-sizing: border-box; padding: 0.5rem; font: inherit;"
          placeholder="Try: Hey @a"
        ></textarea>
        <lr-mention-popover empty-text="No teammates found"></lr-mention-popover>
      </div>
    `;
  },
};

export const CandidateAdmissionLimit: Story = {
  parameters: { docs: { description: { story: 'The first 10,000 candidate positions are admitted. A localized notice discloses omitted input; the popup separately shows at most fifty matching suggestions.' } } },
  render: () => staticDemo('mention-demo-admission', Array.from({ length: 10_001 }, (_, index) => ({
    suggestionId: `candidate-${index}`, label: `Candidate ${index + 1}`,
  }))),
};

export const SeveralTriggers: Story = {
  parameters: { docs: { description: { story: 'One popover serves two triggers, each with its own candidates. With `wordStart`, `/` and `@` open the list only at the start of a word, so links, paths and addresses stay plain text.' } } },
  render: () => {
    let dispose: (() => void) | undefined;
    return html`<div ${ref(wrapper => {
      dispose?.();
      if (!wrapper) return;
      const field = wrapper.querySelector('textarea')!;
      const popover = wrapper.querySelector('lr-mention-popover')!;
      dispose = attachMentionTrigger(field, popover, [
        { trigger: '@', wordStart: true, items: PEOPLE },
        { trigger: '/', wordStart: true, items: [{ suggestionId: 'summary', label: 'summary' }, { suggestionId: 'translate', label: 'translate' }] },
      ]);
    })}>
      <label>Type @ for a person or / for a command <textarea></textarea></label>
      <lr-mention-popover></lr-mention-popover>
    </div>`;
  },
};

export const TemplateVariables: Story = {
  parameters: { docs: { description: { story: 'With `requireMatches` the list stays closed while nothing matches, `escape` keeps `\\{{` as plain text, a closing token already after the caret is reused, and items insert their own `insertText`. The `/` items set `replaceTrigger`, so the command itself disappears.' } } },
  render: () => {
    let dispose: (() => void) | undefined;
    return html`<div ${ref(wrapper => {
      dispose?.();
      if (!wrapper) return;
      const field = wrapper.querySelector('textarea')!;
      const popover = wrapper.querySelector('lr-mention-popover')!;
      dispose = attachMentionTrigger(field, popover, [
        { trigger: '{{', closing: '}}', escape: '\\', requireMatches: true, items: [
          { suggestionId: 'input', label: 'Workflow input', insertText: 'input' },
          { suggestionId: 'region', label: 'Region', insertText: 'region' },
        ] },
        { trigger: '/', wordStart: true, requireMatches: true, items: [
          { suggestionId: 'signature', label: 'signature', insertText: 'Kind regards,', replaceTrigger: true },
        ] },
      ]);
    })}>
      <label>Type {{ for a variable or / for a snippet <textarea></textarea></label>
      <lr-mention-popover></lr-mention-popover>
    </div>`;
  },
};

export const LinkedTextField: Story = {
  render: () => {
    let dispose: (() => void) | undefined;
    return html`<div ${ref(wrapper => {
      dispose?.();
      if (!wrapper) return;
      const field = wrapper.querySelector('textarea')!;
      const popover = wrapper.querySelector('lr-mention-popover')!;
      dispose = attachMentionTrigger(field, popover, { trigger: '[[', closing: ']]', items: PEOPLE });
    })}>
      <label>Type [[ to link a person <textarea></textarea></label>
      <lr-mention-popover></lr-mention-popover>
    </div>`;
  },
};
