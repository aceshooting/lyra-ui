import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import '../../lr-thinking-panel.js';
import '../../lr-streaming-text.js';
import type { LyraThinkingPanel } from '../../lr-thinking-panel.js';
import type { LyraStreamingText } from '../../lr-streaming-text.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: 'ThinkingPanel',
  component: 'lr-thinking-panel',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A collapsible panel for an AI agent\'s intermediate reasoning, distinct from its final response. `mode="live"` shows a pulsing "Thinking…" placeholder and auto-follows new content appended to the default slot while expanded (unless the reader has scrolled up); `mode="post-hoc"` is a static, non-auto-scrolling review of already-finished reasoning. Omit `label` to localize the header; any supplied string, including "Thinking" or an empty string, is a verbatim override.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-thinking-panel style="max-width: 32rem;">
      The user is asking about quarterly revenue trends. I should look at the last four quarters and
      identify any seasonal patterns before drawing a conclusion.
    </lr-thinking-panel>
  `,
};

/** The hover preview's width, style, color, and inward offset can be themed separately without
 *  changing the focus ring or adding a pressed state to the transcript body. */
export const ThemedHoverOutline: Story = {
  name: 'Themed hover outline (cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Hover the transcript body to see `--lr-thinking-panel-body-hover-outline-width`, `--lr-thinking-panel-body-hover-outline-style`, `--lr-thinking-panel-body-hover-outline-color`, and `--lr-thinking-panel-body-hover-outline-offset` inherited from its ancestor. Pressing the body intentionally keeps the same hover preview: it is a scroll region, not an action.',
      },
    },
  },
  render: () => html`
    <div
      style="max-width: 32rem; --lr-thinking-panel-body-hover-outline-width: var(--lr-border-width-thick); --lr-thinking-panel-body-hover-outline-style: dashed; --lr-thinking-panel-body-hover-outline-color: ${storyColor(
        'warning',
      )}; --lr-thinking-panel-body-hover-outline-offset: calc(-1 * var(--lr-border-width-thick));"
    >
      <lr-thinking-panel expanded>
        The user is asking about quarterly revenue trends. I should look at the last four quarters
        and identify any seasonal patterns before drawing a conclusion.
      </lr-thinking-panel>
    </div>
  `,
};

export const PostHocExpanded: Story = {
  name: 'Post-hoc, expanded, with duration',
  render: () => html`
    <lr-thinking-panel mode="post-hoc" expanded duration-ms="4200" style="max-width: 32rem;">
      The user is asking about quarterly revenue trends. I should look at the last four quarters and
      identify any seasonal patterns before drawing a conclusion.
      <br /><br />
      Q1 was flat, Q2 and Q3 both grew roughly 8% quarter over quarter, and Q4 saw a seasonal bump typical
      of this business. Overall trend: steady growth with a predictable Q4 spike.
    </lr-thinking-panel>
  `,
};

export const LivePending: Story = {
  name: 'Live, expanded, still in progress (no duration yet)',
  render: () => html`
    <lr-thinking-panel mode="live" expanded label="Reasoning" style="max-width: 32rem;">
      Weighing a few possible approaches before committing to one…
    </lr-thinking-panel>
  `,
};

export const NarrowLongContent: Story = {
  name: 'Narrow (320px, unbroken content)',
  render: () => html`
    <div style="inline-size:320px;max-inline-size:100%">
      <lr-thinking-panel
        mode="live"
        expanded
        style="--lr-thinking-panel-pending-color: var(--lr-color-warning)"
      >reasoning-${'identifier'.repeat(24)}</lr-thinking-panel>
    </div>
  `,
};

export const Collapsed: Story = {
  render: () => html`
    <lr-thinking-panel mode="post-hoc" duration-ms="820" style="max-width: 32rem;">
      Short reasoning that starts out of view until the header is clicked.
    </lr-thinking-panel>
  `,
};

export const CancelableToggle: Story = {
  name: 'Cancelable toggle proposal',
  render: () => {
    const panelRef = createRef<LyraThinkingPanel>();
    const vetoRef = createRef<HTMLInputElement>();
    const statusRef = createRef<HTMLElement>();
    const onToggleRequest = (event: Event): void => {
      const status = statusRef.value;
      if (!status) return;
      status.textContent = `Requested expanded=${(event as CustomEvent<{ expanded: boolean }>).detail.expanded}`;
      if (vetoRef.value?.checked) {
        event.preventDefault();
        status.textContent += ' (vetoed)';
      }
    };
    const onToggle = (event: Event): void => {
      if (statusRef.value) {
        statusRef.value.textContent += `; committed expanded=${(event as CustomEvent<{ expanded: boolean }>).detail.expanded}`;
      }
    };
    return html`
      <div style="display:grid;gap:0.75rem;max-width:32rem">
        <label><input ${ref(vetoRef)} data-veto type="checkbox" /> Veto the next toggle request</label>
        <div>
          <button type="button" @click=${() => panelRef.value?.focus({ preventScroll: true })}>Focus panel</button>
          <button type="button" @click=${() => panelRef.value?.click()}>Toggle panel</button>
        </div>
        <lr-thinking-panel
          ${ref(panelRef)}
          @lr-toggle-request=${onToggleRequest}
          @lr-toggle=${onToggle}
        >
          Only accepted proposals change this disclosure.
        </lr-thinking-panel>
        <p ${ref(statusRef)} data-status style="margin:0;color:var(--lr-color-text-quiet)"></p>
      </div>
    `;
  },
};

export const DensityAndChrome: Story = {
  name: 'size="s" + frame="plain"',
  render: () => html`
    <div style="display:grid; gap:1rem; max-width:32rem;">
      <lr-thinking-panel expanded>
        Default card framing keeps this reasoning block visually distinct.
      </lr-thinking-panel>
      <lr-thinking-panel size="s" expanded>
        Compact keeps the card while tightening the header and transcript padding.
      </lr-thinking-panel>
      <div style="border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); padding:0.75rem;">
        <lr-thinking-panel frame="plain" expanded>
          Plain nests in existing message chrome without a second outer frame.
        </lr-thinking-panel>
      </div>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          'Top to bottom: the default card, `size="s"` (tighter header/body spacing with chrome intact), and `frame="plain"` inside a container that already supplies the outer border. Plain keeps the panel’s internal disclosure divider.',
      },
    },
  },
};

export const RetunedCompactHeader: Story = {
  name: 'Dense header typography rethemed',
  render: () => html`
    <lr-thinking-panel
      size="s"
      expanded
      style="max-width:32rem; --lr-thinking-panel-compact-header-font-size: var(--lr-font-size-xs);"
    >
      Compact header typography can be tuned independently from the transcript body.
    </lr-thinking-panel>
  `,
};

export const CustomLabel: Story = {
  render: () => html`
    <lr-thinking-panel label="Reasoning" mode="post-hoc" duration-ms="61500" expanded style="max-width: 32rem;">
      A longer chain of reasoning that took over a minute, shown here to demonstrate the
      minutes-and-seconds-free "Xs" duration formatting (identical algorithm to
      lr-tool-call-chip's own duration text).
    </lr-thinking-panel>
  `,
};

export const LiveStreamingDemo: Story = {
  name: 'Live demo (streaming text + auto-scroll, then completes)',
  render: () => {
    const chunks = [
      'The user wants a summary of the incident timeline. ',
      'Let me walk through the log entries in order. ',
      'At 14:02 the first error spike appears in the payments service. ',
      'At 14:05 the on-call engineer was paged. ',
      'At 14:11 a rollback of the previous deploy was initiated. ',
      'At 14:18 error rates returned to baseline. ',
      'I should present this as a short timeline rather than a wall of log lines. ',
      'Drafting the final summary now.',
    ];

    const panelRef = createRef<LyraThinkingPanel>();
    const contentRef = createRef<HTMLElement>();
    const statusRef = createRef<HTMLElement>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let start = 0;
    let i = 0;
    const tick = (): void => {
      const panel = panelRef.value;
      const content = contentRef.value;
      const status = statusRef.value;
      if (!panel || !content || !status) {
        timer = undefined;
        return;
      }
      if (i >= chunks.length) {
        panel.mode = 'post-hoc';
        panel.durationMs = Math.round(performance.now() - start);
        status.textContent = 'Complete.';
        timer = undefined;
        return;
      }
      content.append(chunks[i]!);
      i++;
      status.textContent = `Streaming… (${i}/${chunks.length})`;
      timer = setTimeout(tick, 350);
    };
    const startStreaming = (): void => {
      const panel = panelRef.value;
      const content = contentRef.value;
      const status = statusRef.value;
      if (!panel || !content || !status) return;
      if (timer !== undefined) clearTimeout(timer);
      content.textContent = '';
      // On a second (or later) run, `expanded` is already `true` (a no-op)
      // but `mode` genuinely transitions from 'post-hoc' back to 'live' --
      // that transition alone resets follow and jumps to the
      // latest content, so a reader who scrolled up during the previous
      // run doesn't silently stop auto-following this time.
      panel.mode = 'live';
      panel.durationMs = undefined;
      panel.expanded = true;
      start = performance.now();
      i = 0;
      status.textContent = 'Streaming…';
      timer = setTimeout(tick, 350);
    };

    return html`
      <div style="display:flex; flex-direction:column; gap:0.75rem; max-width:32rem;">
        <lr-thinking-panel ${ref(panelRef)} mode="live">
          <span ${ref(contentRef)} data-content></span>
        </lr-thinking-panel>
        <div style="display:flex; align-items:center; gap:0.5rem;">
          <button
            data-start
            @click=${startStreaming}
            style="font:inherit; font-size:0.8125rem; padding:0.3rem 0.7rem; border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); background:var(--lr-color-surface); cursor:pointer;"
          >
            Start streaming
          </button>
          <span ${ref(statusRef)} data-status style="font-size:0.8125rem; color:var(--lr-color-text-quiet);"></span>
        </div>
        <p style="margin:0; font-size:0.8125rem; color:var(--lr-color-text-quiet);">
          While streaming, scroll the panel up to read earlier lines -- new chunks stop auto-scrolling
          until you scroll back near the bottom yourself.
        </p>
      </div>
    `;
  },
};

export const LiveComposedStreamingTextDemo: Story = {
  name: 'Live demo (composed lr-streaming-text, property-driven -- lr-content-settled)',
  render: () => {
    // Unlike LiveStreamingDemo above (a plain light-DOM <span>, detected by this panel's own
    // MutationObserver), <lr-streaming-text> renders into its own shadow root and takes new text
    // as a property assignment -- a change the MutationObserver alone can never see. Auto-follow
    // here is driven entirely by the composed lr-content-settled event <lr-streaming-text> emits
    // at its own settle point; see this component's own class doc and llms/agent-tools.md.
    const chunks = [
      'The user wants a summary of the incident timeline. ',
      'Let me walk through the log entries in order. ',
      'At 14:02 the first error spike appears in the payments service. ',
      'At 14:05 the on-call engineer was paged. ',
      'At 14:11 a rollback of the previous deploy was initiated. ',
      'At 14:18 error rates returned to baseline. ',
      'I should present this as a short timeline rather than a wall of log lines. ',
      'Drafting the final summary now.',
    ];

    const panelRef = createRef<LyraThinkingPanel>();
    const streamingTextRef = createRef<LyraStreamingText>();
    const statusRef = createRef<HTMLElement>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let start = 0;
    let i = 0;
    let text = '';
    const tick = (): void => {
      const panel = panelRef.value;
      const streamingText = streamingTextRef.value;
      const status = statusRef.value;
      if (!panel || !streamingText || !status) {
        timer = undefined;
        return;
      }
      if (i >= chunks.length) {
        streamingText.streaming = false;
        panel.mode = 'post-hoc';
        panel.durationMs = Math.round(performance.now() - start);
        status.textContent = 'Complete.';
        timer = undefined;
        return;
      }
      text += chunks[i]!;
      streamingText.content = text; // property assignment -- never a light-DOM mutation
      i++;
      status.textContent = `Streaming… (${i}/${chunks.length})`;
      timer = setTimeout(tick, 350);
    };
    const startStreaming = (): void => {
      const panel = panelRef.value;
      const streamingText = streamingTextRef.value;
      const status = statusRef.value;
      if (!panel || !streamingText || !status) return;
      if (timer !== undefined) clearTimeout(timer);
      text = '';
      streamingText.content = '';
      streamingText.streaming = true;
      panel.mode = 'live';
      panel.durationMs = undefined;
      panel.expanded = true;
      start = performance.now();
      i = 0;
      status.textContent = 'Streaming…';
      timer = setTimeout(tick, 350);
    };

    return html`
      <div style="display:flex; flex-direction:column; gap:0.75rem; max-width:32rem;">
        <lr-thinking-panel ${ref(panelRef)} mode="live">
          <lr-streaming-text ${ref(streamingTextRef)} content-mode="plain"></lr-streaming-text>
        </lr-thinking-panel>
        <div style="display:flex; align-items:center; gap:0.5rem;">
          <button
            data-start
            @click=${startStreaming}
            style="font:inherit; font-size:0.8125rem; padding:0.3rem 0.7rem; border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); background:var(--lr-color-surface); cursor:pointer;"
          >
            Start streaming
          </button>
          <span ${ref(statusRef)} data-status style="font-size:0.8125rem; color:var(--lr-color-text-quiet);"></span>
        </div>
        <p style="margin:0; font-size:0.8125rem; color:var(--lr-color-text-quiet);">
          The composed lr-streaming-text takes every chunk as a content property assignment, not a
          light-DOM mutation -- this panel follows it via the composed lr-content-settled event, not
          its MutationObserver. Scroll up mid-stream to confirm stickiness is still released the same
          way.
        </p>
      </div>
    `;
  },
};
