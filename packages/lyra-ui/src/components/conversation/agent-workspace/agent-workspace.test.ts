import { expect, fixture, html, oneEvent, waitUntil } from "@open-wc/testing";
import type {
  AgentRun,
  CancelEventDetail,
  ChatMessage,
  RetrievalChunk,
} from "../../../ai/types.js";
import type { LyraMarkdown } from "../markdown/markdown.class.js";
import type { LyraChatComposer } from '../chat-composer/chat-composer.class.js';
import type { LyraToolTimeline, ToolTimelineEntry } from "../../agent-tools/tool-timeline/tool-timeline.class.js";
import type { LyraToolApprovalDialog } from "../../agent-tools/tool-approval-dialog/tool-approval-dialog.class.js";
import "../../lr-button.js";
import "../../lr-virtual-list.js";
import "../../lr-agent-workspace.js";
import { expectDevWarning } from "../../../../test/expected-dev-warnings.js";
import { collectionTruncationWarningKey } from "../../../internal/collection-snapshot.js";
import type { LyraAgentWorkspace } from "./agent-workspace.class.js";

const run: AgentRun = {
  id: "run-1",
  status: { kind: "collecting", message: "Gathering sources" },
  startedAt: Date.now() - 1_000,
  model: "lyra-test",
  steps: [
    {
      id: "step-1",
      kind: "retrieval",
      label: "Find sources",
      status: { kind: "running" },
    },
  ],
};

const chunk: RetrievalChunk = {
  id: "chunk-1",
  text: "A retrieved passage.",
  score: 0.93,
  source: { id: "doc-1", name: "Guide.md" },
};

const messages: ChatMessage[] = [
  { id: "message-1", role: "assistant", text: "Hello from the agent." },
];

it("renders an empty conversation and the built-in composer", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace></lr-agent-workspace>`
  );
  expect(el.shadowRoot!.querySelector('[part="messages-empty"]')).to.exist;
  expect(el.shadowRoot!.querySelector("lr-chat-composer")).to.exist;
});

it("uses a plain-frame fallback composer without changing a supplied composer", async () => {
  const fallbackHost = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace></lr-agent-workspace>`
  );
  const fallback = fallbackHost.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as (HTMLElement & { updateComplete: Promise<unknown> }) | null;
  expect(
    fallback !== null,
    "the built-in composer renders by default"
  ).to.equal(true);
  if (fallback === null) return;

  await fallback.updateComplete;
  expect(fallback.getAttribute("frame")).to.equal("plain");
  const fallbackBase = fallback.shadowRoot!.querySelector(
    '[part="base"]'
  ) as HTMLElement | null;
  expect(
    fallbackBase !== null,
    "the built-in composer exposes its base part"
  ).to.equal(true);
  if (fallbackBase === null) return;
  const fallbackChrome = getComputedStyle(fallbackBase);
  expect(fallbackChrome.borderTopWidth).to.equal("0px");
  expect(fallbackChrome.paddingTop).to.equal("0px");

  const slottedHost = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace>
      <lr-chat-composer slot="composer" frame="card"></lr-chat-composer>
    </lr-agent-workspace>
  `);
  const supplied = slottedHost.querySelector(
    "lr-chat-composer"
  ) as HTMLElement | null;
  expect(
    supplied !== null,
    "the supplied composer remains in the light DOM"
  ).to.equal(true);
  if (supplied === null) return;
  expect(supplied.getAttribute("frame")).to.equal("card");
  const composerSlot = slottedHost.shadowRoot!.querySelector(
    'slot[name="composer"]'
  ) as HTMLSlotElement | null;
  expect(
    composerSlot !== null,
    "the workspace exposes its composer slot"
  ).to.equal(true);
  if (composerSlot === null) return;
  expect(composerSlot.assignedElements().length).to.equal(1);
});

it("keeps the plain composer's dock edge on the control border while panel dividers take the subtle tier", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace data-lr-theme-scope
      style="--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-surface-border-subtle: rgb(40, 50, 60);"
    ></lr-agent-workspace>
  `);
  const part = (name: string): HTMLElement | null =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);
  const composer = part("composer");
  const header = part("header");
  const base = part("base");
  expect(
    composer !== null && header !== null && base !== null,
    "the workspace renders its base, header and composer parts"
  ).to.equal(true);
  if (composer === null || header === null || base === null) return;
  // The built-in composer is frame="plain" and draws no edge of its own, so this rule is the
  // visible boundary of the text-entry control and must keep control-grade contrast.
  expect(getComputedStyle(composer).borderTopColor).to.equal("rgb(10, 20, 30)");
  expect(getComputedStyle(header).borderBottomColor).to.equal("rgb(40, 50, 60)");
  expect(getComputedStyle(base).borderTopColor).to.equal("rgb(40, 50, 60)");
});

it('clears follow from plain HTML `="false"` and honors without-details/without-composer', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      follow="false"
      without-details
      without-composer
      .run=${run}
    ></lr-agent-workspace>
  `);
  expect(el.follow).to.be.false;
  expect(el.withoutDetails).to.be.true;
  expect(el.withoutComposer).to.be.true;
  await el.updateComplete;
  const viewport = el.shadowRoot!.querySelector(
    "lr-chat-viewport"
  ) as unknown as { follow: boolean };
  expect(viewport.follow).to.be.false;
  // without-details hides the stable details pane even though `run` alone would otherwise show it.
  expect(
    (el.shadowRoot!.querySelector('[part="details"]') as HTMLElement).hidden
  ).to.be.true;
  expect(el.shadowRoot!.querySelectorAll("lr-chat-composer").length).to.equal(
    0
  );
});

it("still defaults follow to true and without-details/without-composer to false with no attribute set", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace></lr-agent-workspace>`
  );
  expect(el.follow).to.be.true;
  expect(el.withoutDetails).to.be.false;
  expect(el.withoutComposer).to.be.false;
});

it("uses localized workspace chrome", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      .strings=${{ agentWorkspaceLabel: "Assistant panel" }}
    ></lr-agent-workspace>
  `);
  expect(
    el.shadowRoot!.querySelector('[part="heading"]')!.textContent
  ).to.equal("Assistant panel");
});

it("preserves explicitly empty label and composer-placeholder overrides", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      label=""
      composer-placeholder=""
      .strings=${{
        agentWorkspaceLabel: "Assistant panel",
        composerPlaceholder: "Write a message",
      }}
    ></lr-agent-workspace>
  `);
  const heading = el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as HTMLElement;
  const textarea = composer.shadowRoot!.querySelector('textarea') as HTMLTextAreaElement;
  expect(heading === null).to.equal(true);
  expect(base.getAttribute("aria-label")).to.equal("");
  expect(textarea.getAttribute("placeholder")).to.equal("");
});

it("composes transcript and agent details from controlled data", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      .messages=${messages}
      .run=${run}
      .tools=${[{ id: "tool-1", name: "search", args: {}, status: "success" }]}
      .retrievalChunks=${[chunk]}
      .groundingAssessment=${{
        supportedClaims: 1,
        unsupportedClaims: 0,
        coverage: 1,
      }}
      .contextSegments=${[
        { id: "context-1", label: "Source", text: "Passage", tokens: 3 },
      ]}
      .metrics=${[{ id: "tokens", label: "Tokens", value: 42 }]}
    ></lr-agent-workspace>
  `);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("lr-chat-message")).to.exist;
  expect(el.shadowRoot!.querySelector("lr-agent-run")).to.exist;
  expect(el.shadowRoot!.querySelector("lr-tool-timeline")).to.exist;
  expect(el.shadowRoot!.querySelector("lr-retrieval-results")).to.exist;
  expect(el.shadowRoot!.querySelector("lr-grounding-summary")).to.exist;
  expect(el.shadowRoot!.querySelector("lr-context-inspector")).to.exist;
  expect(el.shadowRoot!.querySelector('[part="details"]')).to.exist;
});

it('forwards retrieval, context-total, and composer state and restores opt-in defaults', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      retrieval-loading
      retrieval-has-more
      context-total="4321"
      composer-status="streaming"
      composer-min-rows="3"
      composer-max-rows="6"
      .contextSegments=${[
        { id: 'context-1', label: 'Source', text: 'Passage', tokens: 3 },
      ]}
    ></lr-agent-workspace>
  `);
  const results = el.shadowRoot!.querySelector('lr-retrieval-results') as HTMLElement & {
    loading: boolean;
    hasMore: boolean;
  };
  const inspector = el.shadowRoot!.querySelector('lr-context-inspector') as HTMLElement & {
    total: number;
  };
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as HTMLElement & {
    status: string;
    minRows: number;
    maxRows: number;
  };

  expect(results.loading).to.equal(true);
  expect(results.hasMore).to.equal(true);
  expect(inspector.total).to.equal(4321);
  expect(el.composerStatus).to.equal('streaming');
  expect(el.composerMinRows).to.equal(3);
  expect(el.composerMaxRows).to.equal(6);
  expect(composer.status).to.equal('streaming');
  expect(composer.minRows).to.equal(3);
  expect(composer.maxRows).to.equal(6);

  el.retrievalLoading = false;
  el.retrievalHasMore = false;
  el.contextSegments = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-retrieval-results') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-context-inspector') === null).to.be.true;

  const unset = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace></lr-agent-workspace>`
  );
  const defaultComposer = unset.shadowRoot!.querySelector('lr-chat-composer') as HTMLElement & {
    status: string;
    minRows: number;
    maxRows: number;
  };
  expect(unset.retrievalLoading).to.equal(false);
  expect(unset.retrievalHasMore).to.equal(false);
  expect(unset.contextTotal).to.equal(0);
  expect(defaultComposer.status).to.equal('idle');
  expect(defaultComposer.minRows).to.equal(1);
  expect(defaultComposer.maxRows).to.equal(8);
});

it('forwards built-in composer editing, submission, and native textarea options', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      composer-value="ready"
      composer-submit-disabled
      composer-without-enter-submit
      composer-readonly
      composer-minlength="2"
      composer-maxlength="20"
      composer-spellcheck="false"
      composer-autocapitalize="sentences"
      composer-autocorrect="off"
      composer-wrap="hard"
      composer-autocomplete="off"
      composer-inputmode="text"
      composer-enterkeyhint="done"
    ></lr-agent-workspace>
  `);
  const composer = el.shadowRoot!.querySelector<LyraChatComposer>('lr-chat-composer')!;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!;
  const action = composer.shadowRoot!.querySelector<HTMLButtonElement>('[part="action-button"]')!;

  expect(composer.submitDisabled).to.be.true;
  expect(composer.withoutEnterSubmit).to.be.true;
  expect(composer.readonly).to.be.true;
  expect(composer.minlength).to.equal(2);
  expect(composer.maxlength).to.equal(20);
  expect(textarea.readOnly).to.be.true;
  expect(textarea.minLength).to.equal(2);
  expect(textarea.maxLength).to.equal(20);
  expect(textarea.spellcheck).to.be.false;
  expect(textarea.autocapitalize).to.equal('sentences');
  expect(textarea.getAttribute('autocorrect')).to.equal('off');
  expect(textarea.wrap).to.equal('hard');
  expect(textarea.autocomplete).to.equal('off');
  expect(textarea.getAttribute('inputmode')).to.equal('text');
  expect(textarea.getAttribute('enterkeyhint')).to.equal('done');
  if ('enterKeyHint' in textarea) expect(textarea.enterKeyHint).to.equal('done');
  expect(action.disabled).to.be.true;
  expect(textarea.disabled).to.be.false;

  let submitted = false;
  el.addEventListener('lr-submit', () => (submitted = true));
  action.click();
  expect(submitted).to.be.false;

  el.composerSubmitDisabled = false;
  el.composerWithoutStop = true;
  el.composerStatus = 'streaming';
  await el.updateComplete;
  await composer.updateComplete;
  const busyAction = composer.shadowRoot!.querySelector<HTMLButtonElement>('[part="action-button"]')!;
  expect(composer.withoutStop).to.be.true;
  expect(busyAction.disabled).to.be.true;
  let stopped = false;
  el.addEventListener('lr-stop', () => (stopped = true));
  busyAction.click();
  expect(stopped).to.be.false;

  const unset = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
  const defaultComposer = unset.shadowRoot!.querySelector<LyraChatComposer>('lr-chat-composer')!;
  expect(defaultComposer.submitDisabled).to.be.false;
  expect(defaultComposer.withoutStop).to.be.false;
  expect(defaultComposer.withoutEnterSubmit).to.be.false;
  expect(defaultComposer.spellcheck).to.be.true;
  expect(defaultComposer.autocorrect).to.be.true;
});

it('normalizes hostile composer-status without rewriting the workspace host’s authored attribute', async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace composer-status="busy"></lr-agent-workspace>`
  );
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as HTMLElement & {
    status: string;
    updateComplete: Promise<unknown>;
  };
  await composer.updateComplete;

  expect(el.composerStatus).to.equal('idle');
  expect(el.getAttribute('composer-status')).to.equal('busy');
  expect(composer.status).to.equal('idle');
  expect(composer.getAttribute('status')).to.equal('idle');

  (el as unknown as { composerStatus: unknown }).composerStatus = 'busy';
  await el.updateComplete;
  await composer.updateComplete;

  expect(el.composerStatus).to.equal('idle');
  expect(el.getAttribute('composer-status')).to.equal('busy');
  expect(composer.status).to.equal('idle');
});

it('gates built-in detail sections on canonical nonblank collection identities', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
  el.tools = [{ id: ' ', name: 'blank', args: {}, status: 'success' }] as LyraAgentWorkspace['tools'];
  el.retrievalChunks = [{ ...chunk, id: ' ' }, null] as unknown as LyraAgentWorkspace['retrievalChunks'];
  el.citations = [{ id: ' ' }, null] as unknown as LyraAgentWorkspace['citations'];
  el.contextSegments = [{ id: ' ', label: 'blank', text: '', tokens: 0 }] as LyraAgentWorkspace['contextSegments'];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('lr-tool-timeline') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-retrieval-results') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-grounding-summary') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-context-inspector') === null).to.be.true;
});

it('keeps tool entries that reuse an invocation id under different source keys and drops a repeat within one source', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      .tools=${[
        { id: 'call', name: 'search', args: {}, status: 'success', sourceKey: 'run-a' },
        { id: 'call', name: 'search', args: {}, status: 'success', sourceKey: 'run-b' },
        { id: 'call', name: 'search', args: {}, status: 'error', sourceKey: 'run-a' },
        { id: 'plain', name: 'lookup', args: {}, status: 'success' },
      ] satisfies ToolTimelineEntry[]}
    ></lr-agent-workspace>
  `);
  const timeline = el.shadowRoot!.querySelector<LyraToolTimeline>('lr-tool-timeline')!;

  expect(timeline.entries.map((entry) => [entry.sourceKey ?? null, entry.id, entry.status])).to.deep.equal([
    ['run-a', 'call', 'success'],
    ['run-b', 'call', 'success'],
    [null, 'plain', 'success'],
  ]);
});

it('lets a host retry a rejected built-in tool approval without entering the workspace shadow tree', async () => {
  const entry: ToolTimelineEntry = {
    id: 'call-1', name: 'write', args: { path: '/draft' }, status: 'pending', needsApproval: true,
  };
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace .tools=${[entry]}></lr-agent-workspace>
  `);
  const timeline = el.shadowRoot!.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  await timeline.updateComplete;
  timeline.shadowRoot!.querySelector<HTMLElement>('lr-tool-call-chip')!.click();
  await timeline.updateComplete;
  const dialog = timeline.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await customElements.whenDefined('lr-tool-approval-dialog');
  await dialog.updateComplete;
  dialog.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!.click();
  await dialog.updateComplete;
  const editor = dialog.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]')!;
  editor.value = '{"path":"/retry"}';
  editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await dialog.updateComplete;
  el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault());
  dialog.shadowRoot!.querySelector<HTMLButtonElement>('[part="approve-button"]')!.click();
  await timeline.updateComplete;
  expect(timeline.pendingApproval).to.equal('approve');

  // A failed save can reassign the same controlled tools, but that does not release the dialog.
  el.tools = [{ ...entry }];
  await el.updateComplete;
  await timeline.updateComplete;
  expect(timeline.pendingApproval).to.equal('approve');
  el.revertPendingApproval();
  await timeline.updateComplete;
  await dialog.updateComplete;
  expect(timeline.pendingApproval).to.equal(null);
  expect(dialog.open).to.equal(true);
  expect(dialog.pendingAction).to.equal(null);
  expect(editor.value).to.equal('{"path":"/retry"}');
});

it('finalizes a vetoed built-in denial and ignores absent or custom details timelines', async () => {
  const detached = document.createElement('lr-agent-workspace');
  expect(() => detached.finalizePendingApproval()).not.to.throw();
  expect(() => detached.revertPendingApproval()).not.to.throw();

  const entry: ToolTimelineEntry = {
    id: 'call-2', name: 'delete', args: {}, status: 'pending', needsApproval: true,
  };
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace .tools=${[entry]}></lr-agent-workspace>
  `);
  const timeline = el.shadowRoot!.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  await timeline.updateComplete;
  timeline.shadowRoot!.querySelector<HTMLElement>('lr-tool-call-chip')!.click();
  await timeline.updateComplete;
  const dialog = timeline.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await customElements.whenDefined('lr-tool-approval-dialog');
  await dialog.updateComplete;
  el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault());
  dialog.shadowRoot!.querySelector<HTMLButtonElement>('[part="deny-button"]')!.click();
  await timeline.updateComplete;
  expect(timeline.pendingApproval).to.equal('deny');
  el.finalizePendingApproval();
  await timeline.updateComplete;
  expect(timeline.pendingApproval).to.equal(null);
  expect(dialog.open).to.equal(false);

  const custom = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace .tools=${[entry]}></lr-agent-workspace>
  `);
  const hiddenTimeline = custom.shadowRoot!.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  let calls = 0;
  hiddenTimeline.finalizePendingApproval = () => { calls++; };
  hiddenTimeline.revertPendingApproval = () => { calls++; };
  const details = document.createElement('p');
  details.slot = 'details';
  custom.append(details);
  custom.finalizePendingApproval();
  custom.revertPendingApproval();
  expect(calls).to.equal(0);

  const suppressed = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace .tools=${[entry]}></lr-agent-workspace>
  `);
  const suppressedTimeline = suppressed.shadowRoot!.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  await suppressedTimeline.updateComplete;
  suppressedTimeline.shadowRoot!.querySelector<HTMLElement>('lr-tool-call-chip')!.click();
  await suppressedTimeline.updateComplete;
  suppressed.addEventListener('lr-approval-decision-request', (event) => event.preventDefault());
  suppressedTimeline.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!
    .shadowRoot!.querySelector<HTMLButtonElement>('[part="deny-button"]')!.click();
  await suppressedTimeline.updateComplete;
  expect(suppressedTimeline.pendingApproval).to.equal('deny');
  suppressed.withoutDetails = true;
  suppressed.finalizePendingApproval();
  suppressed.revertPendingApproval();
  expect(suppressedTimeline.pendingApproval).to.equal('deny');
  await suppressed.updateComplete;
  expect(suppressed.shadowRoot!.querySelector('lr-tool-timeline') === null).to.be.true;
});

it("forwards caller-supplied retrieval failure text through the child errorText contract", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      retrieval-error-text="Retrieval service unavailable"
    ></lr-agent-workspace>
  `);
  const results = el.shadowRoot!.querySelector(
    "lr-retrieval-results"
  ) as HTMLElement & {
    errorText: string;
    updateComplete: Promise<unknown>;
  };
  await results.updateComplete;

  expect(results.errorText).to.equal("Retrieval service unavailable");
  expect(
    results.shadowRoot!.querySelector('[part="error"]')?.textContent
  ).to.equal("Retrieval service unavailable");
});

it("forwards lr-run-cancel from the built-in agent run carrying that run's own object detail", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace .run=${run}></lr-agent-workspace>`
  );
  await el.updateComplete;
  const agentRun = el.shadowRoot!.querySelector("lr-agent-run");
  expect(
    agentRun === null,
    "the built-in agent run renders when `run` is set"
  ).to.equal(false);

  let detailIsObject = false;
  let reason: string | undefined;
  el.addEventListener("lr-run-cancel", (event) => {
    detailIsObject = typeof event.detail === "object" && event.detail !== null;
    // `event` is typed straight off `LyraAgentWorkspaceEventMap` via LyraElement's
    // addEventListener overload, so reading `.reason` here is only well-typed while that map
    // declares an object detail rather than `undefined`.
    reason = event.detail.reason;
  });
  // Exactly what <lr-agent-run>'s own Cancel button emits (`emit('lr-run-cancel', { runId })`), plus a
  // `reason` the shape allows -- both cross the shadow boundary unchanged.
  agentRun!.dispatchEvent(
    new CustomEvent<CancelEventDetail & { runId: string }>("lr-run-cancel", {
      detail: { runId: "run-1", reason: "stopped" },
      bubbles: true,
      composed: true,
    })
  );

  expect(detailIsObject).to.equal(true);
  expect(reason).to.equal("stopped");
});

it("renders ordered message parts when present while preserving legacy text messages", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      .messages=${[
        {
          id: "parts-message",
          role: "assistant",
          text: "Legacy fallback",
          parts: [
            {
              id: "reasoning",
              type: "reasoning",
              text: "Checking",
              state: "complete",
            },
            {
              id: "answer",
              type: "text",
              text: "Structured answer",
              state: "complete",
            },
          ],
        },
        { id: "legacy-message", role: "assistant", text: "Legacy answer" },
      ]}
    ></lr-agent-workspace>
  `);
  expect(el.shadowRoot!.querySelectorAll("lr-message-parts")).to.have.lengthOf(
    1
  );
  expect(el.shadowRoot!.querySelectorAll("lr-markdown")).to.have.lengthOf(1);
});

it("stops unrelated composed events from its owned Markdown renderer while forwarding lr-render-error", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      .messages=${[{ id: 'm1', role: 'assistant', text: '**Answer**' }]}
    ></lr-agent-workspace>
  `);
  const markdown = el.shadowRoot!.querySelector('lr-markdown')!;
  const leaked: string[] = [];
  for (const name of [
    'lr-highlight-activate',
    'lr-text-select',
    'lr-anchor-result',
  ]) {
    const listener = () => { leaked.push(name); };
    el.addEventListener(name, listener);
    markdown.dispatchEvent(new CustomEvent(name, {
      bubbles: true,
      composed: true,
      detail: {},
    }));
    el.removeEventListener(name, listener);
  }
  expect(leaked).to.deep.equal([]);

  const renderErrors: unknown[] = [];
  const onRenderError = (event: CustomEvent<{ error: unknown }>) => {
    renderErrors.push(event.detail.error);
  };
  el.addEventListener('lr-render-error', onRenderError);
  const boom = new Error('fence render failure');
  markdown.dispatchEvent(new CustomEvent('lr-render-error', {
    bubbles: true,
    composed: true,
    detail: { error: boom },
  }));
  el.removeEventListener('lr-render-error', onRenderError);
  expect(renderErrors).to.deep.equal([boom]);
});

it("forwards canonical Markdown link activation without the retired alias", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      .messages=${[{ id: 'm1', role: 'assistant', text: '[Setup](/docs/setup)' }]}
    ></lr-agent-workspace>
  `);
  const markdown = el.shadowRoot!.querySelector('lr-markdown') as LyraMarkdown;
  markdown.setAttribute('internal-link-prefix', '/docs/');
  await markdown.updateComplete;
  await waitUntil(() => markdown.shadowRoot!.querySelector('a') !== null);

  let retiredAliasCount = 0;
  el.addEventListener('lr-link-click', () => retiredAliasCount++);
  const canonicalEvent = oneEvent(el, 'lr-link-activate');
  markdown.shadowRoot!.querySelector('a')!.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
  );

  const event = await canonicalEvent;
  expect(event.detail).to.deep.equal({ href: '/docs/setup' });
  expect(retiredAliasCount).to.equal(0);
});

it("projects built-in messages as viewport rows so unread boundaries use message indices", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace
    unread-start-index="1"
    .messages=${[
      { id: "m-1", role: "assistant", text: "First" },
      { id: "m-2", role: "assistant", text: "Second" },
      { id: "m-3", role: "assistant", text: "Third" },
    ]}
  ></lr-agent-workspace>`);
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
  const rows = el.shadowRoot!.querySelectorAll("lr-chat-message");
  const boundary = el.shadowRoot!.querySelector(
    "[data-lr-chat-viewport-unread-boundary]"
  );
  const rowElements: Element[] = Array.from(rows);
  expect(rows).to.have.lengthOf(3);
  expect(
    rowElements.indexOf(boundary?.nextElementSibling as Element)
  ).to.equal(1);
});

it("forwards a slotted virtual list as the viewport's virtual content shape", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace>
      <lr-virtual-list
        slot="messages"
        .items=${[1, 2, 3]}
        .renderItem=${(item: unknown) => html`${item}`}
      ></lr-virtual-list>
    </lr-agent-workspace>
  `);
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
  const viewport = el.shadowRoot!.querySelector("lr-chat-viewport")!;
  expect(
    viewport
      .shadowRoot!.querySelector('[part="scroll"]')!
      .hasAttribute("tabindex")
  ).to.be.false;
});

it("forwards a stable message id with retry events", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace
      .messages=${[
        {
          id: "message-7",
          role: "assistant",
          status: "failed",
          text: "Failed",
        },
      ]}
    ></lr-agent-workspace>`
  );
  const message = el.shadowRoot!.querySelector("lr-chat-message")!;
  const event = oneEvent(el, "lr-message-retry");
  message
    .shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!
    .click();
  expect((await event).detail).to.deep.equal({ messageId: "message-7" });
});

it("forwards a controlled retrieval selection as lr-retrieval-select, without leaking child events", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace .retrievalChunks=${[chunk]}></lr-agent-workspace>
  `);
  const results = el.shadowRoot!.querySelector("lr-retrieval-results")!;

  let rawLeaked = false;
  el.addEventListener("lr-selection-change", () => {
    rawLeaked = true;
  });
  let forwardedCount = 0;
  el.addEventListener("lr-retrieval-select", () => {
    forwardedCount += 1;
  });

  const listener = oneEvent(el, "lr-retrieval-select");
  results.dispatchEvent(
    new CustomEvent("lr-selection-change", {
      detail: { selectedChunkIds: ['chunk-1'], chunks: [chunk] },
      bubbles: true,
      composed: true,
    })
  );
  const event = (await listener) as CustomEvent<{
    chunkIds: string[];
    chunks: (typeof chunk)[];
  }>;

  expect(event.detail).to.deep.equal({ chunkIds: ['chunk-1'], chunks: [chunk] });
  expect(
    el.selectedRetrievalChunkIds,
    "request events do not mutate controlled selection"
  ).to.deep.equal([]);
  results.dispatchEvent(
    new CustomEvent("lr-select", {
      detail: { chunkIds: ['chunk-1'], chunks: [chunk] },
      bubbles: true,
      composed: true,
    })
  );
  expect(forwardedCount, "the deprecated alias does not trigger another forwarded event").to.equal(1);
  expect(
    rawLeaked,
    "the raw lr-selection-change from lr-retrieval-results must not leak past agent-workspace"
  ).to.be.false;
});

it("owns a clone-owned snapshot of selectedRetrievalChunkIds -- a later mutation of the assigned array does not change the retained value", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace></lr-agent-workspace>`
  );
  const source = ["chunk-1", "chunk-2"];
  el.selectedRetrievalChunkIds = source;
  source.push("chunk-3");
  source[0] = "mutated";

  expect(el.selectedRetrievalChunkIds).to.not.equal(source);
  expect(el.selectedRetrievalChunkIds).to.deep.equal(["chunk-1", "chunk-2"]);
});

it("lets named slots replace the data-driven transcript and details", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace .messages=${messages}>
      <div slot="details" id="custom-details">Custom details</div>
      <div slot="composer" id="custom-composer">Custom composer</div>
    </lr-agent-workspace>
  `);
  expect(el.querySelector("#custom-composer")).to.exist;
  expect(el.querySelector("#custom-details")).to.exist;
});

it("observes details content added and removed after mount", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace></lr-agent-workspace>`
  );
  const body = el.shadowRoot!.querySelector('[part="body"]')!;
  expect(body.getAttribute("data-details")).to.equal("false");

  const details = document.createElement("div");
  details.slot = "details";
  details.textContent = "Dynamic details";
  el.append(details);
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(body.getAttribute("data-details")).to.equal("true");
  expect(
    (el.shadowRoot!.querySelector('[part="details"]') as HTMLElement).hidden
  ).to.be.false;

  details.remove();
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(body.getAttribute("data-details")).to.equal("false");
  expect(
    (el.shadowRoot!.querySelector('[part="details"]') as HTMLElement).hidden
  ).to.be.true;
});

it("without-composer suppresses only the built-in fallback and keeps a custom composer visible", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace without-composer>
      <div slot="composer" id="custom-composer">Custom composer</div>
    </lr-agent-workspace>
  `);
  expect(el.shadowRoot!.querySelector("lr-chat-composer") == null).to.be.true;
  expect(
    (el.shadowRoot!.querySelector('[part="composer"]') as HTMLElement).hidden
  ).to.be.false;
  expect(el.querySelector("#custom-composer")).to.exist;
});

it("renders a bounded latest-message window for very large fallback transcripts", async function () {
  // Rendering 500 lr-chat-message children is inherently more expensive than the framework's
  // default budget assumes, especially on non-Chromium engines and under CI/full-suite
  // contention -- give this one test a margined threshold (see document-library.test.ts's
  // equivalent 1000-row case and web-test-runner.config.js's shared 6000ms default).
  this.timeout(20_000);
  const manyMessages: ChatMessage[] = Array.from(
    { length: 510 },
    (_, index) => ({
      id: `message-${index}`,
      role: "assistant",
      text: `Message ${index}`,
    })
  );
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace
      .messages=${manyMessages}
      unread-start-index="505"
    ></lr-agent-workspace>`
  );
  const rendered = el.shadowRoot!.querySelectorAll("lr-chat-message");
  expect(rendered).to.have.lengthOf(500);
  expect((rendered[0] as HTMLElement).getAttribute("message-id")).to.equal(
    "message-10"
  );
  const viewport = el.shadowRoot!.querySelector(
    "lr-chat-viewport"
  ) as unknown as {
    unreadStartIndex: number | null;
  };
  expect(viewport.unreadStartIndex).to.equal(495);
});

it("recomputes the unread index when the messages slot is filled or emptied after mount", async () => {
  // `safeUnreadStartIndex` branches on `hasSlotted('messages')`: a slotted transcript owns its own
  // indexing, so the authored index passes through untouched, while the data-driven list remaps it
  // through the deduplicated projection. Without a `slotchange` binding on that slot the branch is
  // only ever evaluated at mount, so slotting a transcript in (or pulling it back out) later leaves
  // the viewport reading the wrong boundary.
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace
    unread-start-index="9"
    .messages=${[
      { id: "first", role: "assistant", text: "First" },
      { id: "first", role: "assistant", text: "Ignored duplicate" },
      { id: "", role: "assistant", text: "Ignored empty" },
      { id: "second", role: "assistant", text: "Second" },
    ]}
  ></lr-agent-workspace>`);
  const viewport = el.shadowRoot!.querySelector("lr-chat-viewport") as HTMLElement & {
    unreadStartIndex: number | null;
  };
  const messagesSlot = el.shadowRoot!.querySelector(
    'slot[name="messages"]'
  ) as HTMLSlotElement;
  // Two of the four authored messages survive deduplication, so the data-driven branch remaps 9
  // down to 2. Both branches land past the last rendered row, which keeps the composed viewport's
  // own unread-divider offset at null throughout -- otherwise this test would be measuring
  // lr-chat-viewport's separate change-in-update wart rather than the slot binding.
  expect(viewport.unreadStartIndex).to.equal(2);

  const slotted = document.createElement("div");
  slotted.slot = "messages";
  slotted.textContent = "Virtualized transcript";
  let changed = oneEvent(messagesSlot, "slotchange");
  el.append(slotted);
  await changed;
  await el.updateComplete;
  expect(
    viewport.unreadStartIndex,
    "a slotted transcript passes the authored index straight through"
  ).to.equal(9);

  changed = oneEvent(messagesSlot, "slotchange");
  slotted.remove();
  await changed;
  await el.updateComplete;
  expect(
    viewport.unreadStartIndex,
    "removing it returns to the projected data-driven index"
  ).to.equal(2);
});

it("maps the authored unread index through the same normalized message projection", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace
    unread-start-index="3"
    .messages=${[
      { id: "first", role: "assistant", text: "First" },
      { id: "first", role: "assistant", text: "Ignored duplicate" },
      { id: "", role: "assistant", text: "Ignored empty" },
      { id: "second", role: "assistant", text: "Second" },
    ]}
  ></lr-agent-workspace>`);
  const viewport = el.shadowRoot!.querySelector("lr-chat-viewport") as HTMLElement & {
    unreadStartIndex: number | null;
  };
  expect(viewport.unreadStartIndex).to.equal(1);
});

it("uses both narrow body tracks without leaving dead space above the composer", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      style="inline-size:360px; block-size:640px"
      .messages=${messages}
    >
      <div slot="details" style="block-size:500px">Tall details</div>
    </lr-agent-workspace>
  `);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  const details = el.shadowRoot!.querySelector(
    '[part="details"]'
  ) as HTMLElement;
  expect(
    Math.abs(
      body.getBoundingClientRect().bottom -
        details.getBoundingClientRect().bottom
    )
  ).to.be.at.most(1);
  expect(
    (
      el.shadowRoot!.querySelector('[part="conversation"]') as HTMLElement
    ).getBoundingClientRect().height
  ).to.be.greaterThan(100);
});

it("contains long localized workspace content at 320px", async () => {
  const longText = "LocalizedWorkspaceContentWithoutNaturalBreaks".repeat(4);
  const longMessages: ChatMessage[] = [
    { id: "long-message", role: "assistant", text: longText },
  ];
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size:320px; block-size:640px">
      <lr-agent-workspace
        style="inline-size:100%; block-size:100%"
        .messages=${longMessages}
        .strings=${{
          agentWorkspaceLabel: longText,
          composerPlaceholder: longText,
        }}
      >
        <lr-button slot="header-actions" size="s" variant="neutral"
          >${longText}</lr-button
        >
      </lr-agent-workspace>
    </div>
  `);
  const el = wrapper.querySelector(
    "lr-agent-workspace"
  ) as LyraAgentWorkspace | null;
  expect(
    el !== null,
    "the workspace renders inside the 320px allocation"
  ).to.equal(true);
  if (el === null) return;

  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const base = el.shadowRoot!.querySelector(
    '[part="base"]'
  ) as HTMLElement | null;
  const heading = el.shadowRoot!.querySelector(
    '[part="heading"]'
  ) as HTMLElement | null;
  expect(base !== null, "the workspace exposes its base part").to.equal(true);
  expect(heading !== null, "the workspace exposes its heading part").to.equal(
    true
  );
  if (base === null || heading === null) return;

  expect(el.getBoundingClientRect().width).to.be.at.most(321);
  expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
  expect(heading.scrollWidth).to.be.at.most(heading.clientWidth + 1);
});

it("is accessible in a populated state", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace
      .messages=${messages}
      .run=${run}
    ></lr-agent-workspace>`
  );
  expect(el.shadowRoot!.querySelector("lr-chat-message")).to.exist;
  await expect(el).to.be.accessible();
});

// -- Bridged child events ---------------------------------------------------

it("forwards composer input without mutating the controlled draft", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace .run=${run}></lr-agent-workspace>`
  );
  await el.updateComplete;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as HTMLElement;
  expect(composer != null, "the composer renders by default").to.equal(true);

  const forwarded = oneEvent(el, "lr-input");
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      detail: { value: "draft text" },
      bubbles: true,
      composed: true,
    })
  );
  expect((await forwarded).detail).to.deep.equal({ value: "draft text" });
  await el.updateComplete;
  expect(el.composerValue, "the host applies accepted value changes").to.equal(
    ""
  );
});

it("forwards follow requests without mutating controlled follow state", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace .run=${run}></lr-agent-workspace>`
  );
  await el.updateComplete;
  const viewport = el.shadowRoot!.querySelector(
    "lr-chat-viewport"
  ) as HTMLElement;
  expect(el.follow, "follow defaults on").to.be.true;

  const released = oneEvent(el, "lr-follow-change");
  viewport.dispatchEvent(
    new CustomEvent("lr-follow-change", {
      detail: { following: false },
      bubbles: true,
      composed: true,
    })
  );
  expect((await released).detail).to.deep.equal({ following: false });
  await el.updateComplete;
  expect(el.follow, "the host applies accepted follow changes").to.be.true;

  const reengaged = oneEvent(el, "lr-follow-change");
  viewport.dispatchEvent(
    new CustomEvent("lr-follow-change", {
      detail: { following: true },
      bubbles: true,
      composed: true,
    })
  );
  expect((await reengaged).detail).to.deep.equal({ following: true });
  await el.updateComplete;
  expect(el.follow).to.be.true;
});

it("preserves an explicitly empty accessible-name override by presence", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace aria-label=""></lr-agent-workspace>`
  );
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("");
});

it("uses first-wins identity for duplicate message ids in the bounded fallback", async () => {
  const el = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace
      .messages=${[
        { id: "same", role: "assistant", text: "first" },
        { id: "same", role: "assistant", text: "second" },
      ]}
    ></lr-agent-workspace>`
  );
  const rendered = el.shadowRoot!.querySelectorAll("lr-chat-message");
  expect(rendered).to.have.lengthOf(1);
  expect(
    (
      rendered[0]!.querySelector("lr-markdown") as HTMLElement & {
        content: string;
      }
    ).content
  ).to.equal("first");
});

it("normalizes nonempty message identities before applying the 500-message window", async () => {
  const repeatedTail = Array.from({ length: 499 }, () => ({
    id: "tail",
    role: "assistant" as const,
    text: "duplicate tail",
  }));
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace
    .messages=${[
      { id: "kept", role: "assistant", text: "kept before malformed tail" },
      ...repeatedTail,
      { id: "", role: "assistant", text: "empty" },
      { id: "   ", role: "assistant", text: "whitespace" },
    ]}
  ></lr-agent-workspace>`);

  const rendered = [...el.shadowRoot!.querySelectorAll<HTMLElement>("lr-chat-message")];
  expect(rendered.map((message) => message.getAttribute("message-id"))).to.deep.equal([
    "kept",
    "tail",
  ]);
});

describe("definite-allocation overflow", () => {
  it("clips oversized header and composer content instead of scrolling, collapsing the conversation row", async () => {
    const shell = await fixture<HTMLElement>(html`
      <div style="block-size: 200px; inline-size: 40rem">
        <lr-agent-workspace>
          <div slot="header-actions" style="block-size: 300px">toolbar</div>
          <div slot="composer" style="block-size: 300px">composer</div>
        </lr-agent-workspace>
      </div>
    `);
    const el = shell.querySelector<LyraAgentWorkspace>("lr-agent-workspace")!;
    await el.updateComplete;
    const root = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

    expect(root.clientHeight).to.be.at.most(200);
    expect(root.scrollHeight > root.clientHeight).to.be.true;
    expect(body.clientHeight).to.equal(0);
    expect(
      Math.round(header.getBoundingClientRect().bottom - root.getBoundingClientRect().bottom) > 0
    ).to.be.true;
  });

  it("gives an oversized header toolbar its own scroll owner through ::part(header)", async () => {
    const shell = await fixture<HTMLElement>(html`
      <div class="workspace-shell" style="block-size: 200px; inline-size: 40rem">
        <style>
          .workspace-shell lr-agent-workspace::part(header) {
            max-block-size: 64px;
            overflow: auto;
          }
        </style>
        <lr-agent-workspace>
          <div slot="header-actions" style="block-size: 300px">toolbar</div>
        </lr-agent-workspace>
      </div>
    `);
    const el = shell.querySelector<LyraAgentWorkspace>("lr-agent-workspace")!;
    await el.updateComplete;
    const root = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

    expect(header.scrollHeight > header.clientHeight).to.be.true;
    expect(root.scrollHeight).to.equal(root.clientHeight);
    expect(body.clientHeight > 0).to.be.true;
    header.scrollTop = 100;
    expect(header.scrollTop > 0).to.be.true;
  });

  it("gives a tall custom composer its own scroll owner through ::part(composer)", async () => {
    const shell = await fixture<HTMLElement>(html`
      <div class="composer-shell" style="block-size: 200px; inline-size: 40rem">
        <style>
          .composer-shell lr-agent-workspace::part(composer) {
            max-block-size: 72px;
            overflow: auto;
          }
        </style>
        <lr-agent-workspace>
          <div slot="composer" style="block-size: 300px">composer</div>
        </lr-agent-workspace>
      </div>
    `);
    const el = shell.querySelector<LyraAgentWorkspace>("lr-agent-workspace")!;
    await el.updateComplete;
    const root = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const composer = el.shadowRoot!.querySelector<HTMLElement>('[part="composer"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

    expect(composer.scrollHeight > composer.clientHeight).to.be.true;
    expect(root.scrollHeight).to.equal(root.clientHeight);
    expect(body.clientHeight > 0).to.be.true;
  });
});

describe("a slotted [hidden] message", () => {
  it("is removed from the rendered box, not just from the accessibility tree", async () => {
    const el = await fixture<LyraAgentWorkspace>(html`
      <lr-agent-workspace>
        <div id="gone" slot="messages" hidden>filtered out</div>
        <div id="shown" slot="messages">still here</div>
      </lr-agent-workspace>
    `);
    await el.updateComplete;
    const gone = el.querySelector<HTMLElement>("#gone")!;
    const shown = el.querySelector<HTMLElement>("#shown")!;
    expect(getComputedStyle(gone).display).to.equal("none");
    expect(gone.getClientRects().length).to.equal(0);
    // The companion proves the slot[name='messages']::slotted(*) rule is still live, so the
    // assertion above cannot pass merely because the workspace stopped styling its messages.
    expect(getComputedStyle(shown).display).to.equal("block");
    expect(shown.getClientRects().length).to.equal(1);
  });

  it("still lets find-in-page reveal a hidden='until-found' message", async () => {
    const el = await fixture<LyraAgentWorkspace>(html`
      <lr-agent-workspace>
        <div id="findable" slot="messages" hidden="until-found">collapsed transcript</div>
      </lr-agent-workspace>
    `);
    await el.updateComplete;
    expect(
      getComputedStyle(el.querySelector<HTMLElement>("#findable")!).display
    ).to.equal("block");
  });
});

it('forwards streaming-render to every message-parts renderer, defaulting to progressive', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace
      .messages=${[
        {
          id: 'progressive-message',
          role: 'assistant',
          text: '',
          parts: [{ id: 'answer', type: 'text', text: '# Settled heading\n\nstreaming tail', state: 'streaming' }],
        },
      ]}
    ></lr-agent-workspace>
  `);
  const parts = el.shadowRoot!.querySelector('lr-message-parts') as HTMLElement & { streamingRender: string; updateComplete: Promise<boolean> };
  expect(el.streamingRender).to.equal('progressive');
  expect(parts.streamingRender).to.equal('progressive');
  el.setAttribute('streaming-render', 'plain');
  await el.updateComplete;
  await parts.updateComplete;
  expect(parts.streamingRender).to.equal('plain');
  el.setAttribute('streaming-render', 'progressive');
  await el.updateComplete;
  await parts.updateComplete;
  expect(parts.streamingRender).to.equal('progressive');
  const markdown = parts.shadowRoot!.querySelector('lr-markdown') as HTMLElement & { streamingRender: string; streaming: boolean };
  expect([markdown.streamingRender, markdown.streaming]).to.deep.equal(['progressive', true]);
  await waitUntil(
    () => markdown.shadowRoot?.querySelector('[part="content"] h1')?.textContent === 'Settled heading',
    'the workspace message never rendered its settled heading progressively',
  );
});

describe('empty header-actions wrapper', () => {
  it('takes no layout space until an action is slotted, then participates again', async () => {
    const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
    const actions = () => el.shadowRoot!.querySelector<HTMLElement>('[part="header-actions"]')!;
    expect(getComputedStyle(actions()).display, 'empty wrapper').to.equal('none');

    const button = document.createElement('button');
    button.slot = 'header-actions';
    button.textContent = 'Export';
    el.append(button);
    await waitUntil(() => getComputedStyle(actions()).display !== 'none');
    expect(actions().getBoundingClientRect().width).to.be.greaterThan(0);

    button.remove();
    await waitUntil(() => getComputedStyle(actions()).display === 'none');
  });
});

it("keeps the newest messages when the snapshot budget runs out", () => {
  expectDevWarning(collectionTruncationWarningKey("lr-agent-workspace", "messages"));
  const el = document.createElement("lr-agent-workspace") as LyraAgentWorkspace;
  const rows = Array.from({ length: 9_000 }, (_, i) => ({ a: i, b: i, c: i, d: i, e: i }));
  el.messages = [
    { id: "history", role: "assistant", text: "Rows", metadata: { rows } },
    { id: "question", role: "user", text: "Next?" },
    { id: "answer", role: "assistant", text: "Streaming" },
  ];
  expect(el.messages.map((message) => message.id)).to.deep.equal(["question", "answer"]);
});

it("does not re-feed unchanged detail data on an unrelated re-render", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace
    .tools=${[{ id: "tool-1", name: "search", args: {}, status: "success" }]}
    .retrievalChunks=${[chunk]}
  ></lr-agent-workspace>`);
  const timeline = el.shadowRoot!.querySelector("lr-tool-timeline") as LyraToolTimeline;
  const results = el.shadowRoot!.querySelector("lr-retrieval-results") as HTMLElement & { chunks: readonly RetrievalChunk[] };
  const entries = timeline.entries;
  const chunks = results.chunks;
  el.composerValue = "draft";
  await el.updateComplete;
  expect(timeline.entries === entries).to.be.true;
  expect(results.chunks === chunks).to.be.true;
  el.retrievalChunks = [{ ...chunk, id: 'replacement' }];
  await el.updateComplete;
  expect(results.chunks === chunks).to.be.false;
  expect(results.chunks.map((entry) => entry.id)).to.deep.equal(['replacement']);
});

it('grows with slotted content inside an auto-height parent', async () => {
  const shell = await fixture<HTMLElement>(html`<div><lr-agent-workspace>
    <div slot="composer" style="height:180px">Compose</div>
  </lr-agent-workspace></div>`);
  const host = shell.querySelector('lr-agent-workspace')!;
  await host.updateComplete;
  const bottom = host.querySelector('[slot="composer"]')!.getBoundingClientRect().bottom;
  expect(host.getBoundingClientRect().height).to.be.greaterThan(180);
  expect(bottom).to.be.at.most(shell.getBoundingClientRect().bottom + 1);
});

it("gives an overflowing text-only details pane a tab stop and keeps its landmark", async () => {
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace style="inline-size:360px; block-size:640px" .messages=${messages}>
      <div slot="details" style="block-size:2rem">Short details</div>
    </lr-agent-workspace>
  `);
  const details = el.shadowRoot!.querySelector<HTMLElement>('[part="details"]')!;
  await waitUntil(() => details.clientHeight > 0, "details pane laid out");
  expect(details.hasAttribute("tabindex")).to.equal(false);
  el.querySelector<HTMLElement>('[slot="details"]')!.style.blockSize = "1500px";
  await waitUntil(() => details.getAttribute("tabindex") === "0", "overflowing pane takes a tab stop");
  expect(details.hasAttribute("role")).to.equal(false);
  expect(details.getAttribute("aria-label")).to.equal("Run details");
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(
    html`<lr-agent-workspace
      unread-start-index=""
      composer-min-rows=""
      composer-max-rows=""
      context-total=""
    ></lr-agent-workspace>`,
  );
  const props = el as unknown as Record<string, unknown>;
  expect(
    ['unreadStartIndex', 'composerMinRows', 'composerMaxRows', 'contextTotal'].map((key) => props[key]),
  ).to.deep.equal([null, 1, 8, 0]);
});

it('omits unread boundaries when messages are empty even with unread-start-index set', async () => {
  for (const unreadAttr of ['0', '5']) {
    const el = await fixture<LyraAgentWorkspace>(
      html`<lr-agent-workspace unread-start-index=${unreadAttr} follow="false"></lr-agent-workspace>`,
    );
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('lr-chat-viewport') as HTMLElement & {
      unreadStartIndex: number | null;
      updateComplete: Promise<unknown>;
    };
    await viewport.updateComplete;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    expect(viewport.unreadStartIndex).to.equal(null);
    expect(viewport.shadowRoot!.querySelector('[part="unread-divider"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-lr-chat-viewport-unread-boundary]') === null).to.equal(true);
  }
});

it('forwards composer-autocorrect attribute presence and removal onto the built-in textarea', async () => {
  const explicitOn = await fixture<LyraAgentWorkspace>(
    html`<lr-agent-workspace composer-autocorrect="on"></lr-agent-workspace>`,
  );
  const onComposer = explicitOn.shadowRoot!.querySelector<LyraChatComposer>('lr-chat-composer')!;
  await onComposer.updateComplete;
  expect(onComposer.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!.getAttribute('autocorrect')).to.equal('on');

  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
  const composer = el.shadowRoot!.querySelector<LyraChatComposer>('lr-chat-composer')!;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!;
  expect(textarea.hasAttribute('autocorrect')).to.equal(false);

  el.setAttribute('composer-autocorrect', '');
  await el.updateComplete;
  await composer.updateComplete;
  expect(textarea.getAttribute('autocorrect')).to.equal('on');

  el.removeAttribute('composer-autocorrect');
  await el.updateComplete;
  await composer.updateComplete;
  expect(textarea.hasAttribute('autocorrect')).to.equal(false);
});

describe("lr-agent-workspace header region", () => {
  it("drops the empty header when the label is empty and nothing else fills it", async () => {
    const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace label="" style="block-size: 300px"></lr-agent-workspace>`);
    await el.updateComplete;
    const root = el.shadowRoot!;
    const header = root.querySelector<HTMLElement>('[part="header"]')!;
    expect(getComputedStyle(header).display).to.equal("none");
    const base = root.querySelector<HTMLElement>('[part="base"]')!;
    const body = root.querySelector<HTMLElement>('[part="body"]')!;
    const composer = root.querySelector<HTMLElement>('[part="composer"]')!;
    const box = base.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(base).borderBlockStartWidth);
    const borderEnd = parseFloat(getComputedStyle(base).borderBlockEndWidth);
    expect(Math.round(body.getBoundingClientRect().top - (box.top + border))).to.equal(0);
    expect(Math.round(box.bottom - borderEnd - composer.getBoundingClientRect().bottom)).to.equal(0);
    expect(body.getBoundingClientRect().height > 0).to.equal(true);
  });

  it("keeps the header for a label or slotted header actions", async () => {
    const labelled = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
    expect(getComputedStyle(labelled.shadowRoot!.querySelector('[part="header"]')!).display).to.equal("flex");
    const actions = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace label=""><button slot="header-actions">Share</button></lr-agent-workspace>`);
    await actions.updateComplete;
    expect(getComputedStyle(actions.shadowRoot!.querySelector('[part="header"]')!).display).to.equal("flex");
  });
});

describe("lr-agent-workspace region aria-labelledby and updateComplete lifecycle", () => {
  it("releases aria-labelledby on disconnect and re-acquires it across reconnect and document adoption", async () => {
    const host = await fixture<HTMLElement>(html`
      <div>
        <h2 id="ws-title-a">Workspace Alpha</h2>
        <lr-agent-workspace aria-labelledby="ws-title-a"></lr-agent-workspace>
      </div>
    `);
    const el = host.querySelector<LyraAgentWorkspace>("lr-agent-workspace")!;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')! as HTMLElement & {
      ariaLabelledByElements?: readonly Element[] | null;
    };
    const titleA = host.querySelector("#ws-title-a")!;
    const priv = el as unknown as { regionLabel?: { target: HTMLElement | null } };
    expect(priv.regionLabel !== undefined).to.equal(true);
    if ("ariaLabelledByElements" in base) {
      expect((base.ariaLabelledByElements ?? []).includes(titleA)).to.equal(true);
    }

    el.remove();
    expect(priv.regionLabel === undefined).to.equal(true);
    if ("ariaLabelledByElements" in base) {
      expect((base.ariaLabelledByElements ?? []).length).to.equal(0);
    }

    const shadowHost = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = shadowHost.attachShadow({ mode: "open" });
    const titleB = document.createElement("h2");
    titleB.id = "ws-title-a";
    titleB.textContent = "Workspace Beta";
    shadow.append(titleB, el);
    await el.updateComplete;
    expect(priv.regionLabel !== undefined).to.equal(true);
    if ("ariaLabelledByElements" in base) {
      expect((base.ariaLabelledByElements ?? []).includes(titleB)).to.equal(true);
    }

    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      const titleC = iframeDoc.createElement("h2");
      titleC.id = "ws-title-a";
      titleC.textContent = "Workspace Gamma";
      iframeDoc.body.append(titleC);
      iframeDoc.body.append(el);
      await el.updateComplete;
      expect(priv.regionLabel !== undefined).to.equal(true);
      if ("ariaLabelledByElements" in base) {
        expect((base.ariaLabelledByElements ?? []).includes(titleC)).to.equal(true);
      }
    } finally {
      iframe.remove();
    }
  });

  it("preserves updateComplete Promise identity while idle", async () => {
    const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace></lr-agent-workspace>`);
    await el.updateComplete;
    const first = el.updateComplete;
    const second = el.updateComplete;
    expect(first === second).to.equal(true);
  });
});

it('parses composer-spellcheck="FALSE" as false in any letter case', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace composer-spellcheck="FALSE"></lr-agent-workspace>`);
  const composer = el.shadowRoot!.querySelector<LyraChatComposer>('lr-chat-composer')!;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!;
  expect(el.composerSpellcheck).to.equal(false);
  expect(textarea.getAttribute('spellcheck')).to.equal('false');

  for (const value of ['', 'True']) {
    el.setAttribute('composer-spellcheck', value);
    expect(el.composerSpellcheck, `"${value}"`).to.equal(true);
    el.setAttribute('composer-spellcheck', 'False');
    expect(el.composerSpellcheck).to.equal(false);
  }
  el.removeAttribute('composer-spellcheck');
  await el.updateComplete;
  await composer.updateComplete;
  expect(textarea.getAttribute('spellcheck')).to.equal('true');
});

it('forwards fenceRenderers to messages with and without parts, and leaves it unset by default', async () => {
  const text = '```diagram\na-b\n```';
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace .messages=${[
    { id: 'parts', role: 'assistant', text: '', parts: [{ id: 'answer', type: 'text', text }] },
    { id: 'text', role: 'assistant', text },
  ]}></lr-agent-workspace>`);
  type Forwarding = HTMLElement & { fenceRenderers?: unknown };
  const targets = () => ['lr-message-parts', 'lr-markdown'].map(name => el.shadowRoot!.querySelector<Forwarding>(name)!.fenceRenderers);
  expect(targets()).to.deep.equal([undefined, undefined]);
  const renderers = { diagram: () => null };
  el.fenceRenderers = renderers;
  await el.updateComplete;
  expect(targets().map(value => value === renderers)).to.deep.equal([true, true]);
});

it('bubbles lr-render-error from throwing fenceRenderers consistently on message.text and message.parts', async () => {
  const text = '```diagram\na -> b\n```';
  for (const mode of ['text', 'parts'] as const) {
    const boom = new Error(`boom-${mode}`);
    const messages = mode === 'parts'
      ? [{ id: 'm1', role: 'assistant' as const, text: '', parts: [{ id: 'p1', type: 'text' as const, text }] }]
      : [{ id: 'm1', role: 'assistant' as const, text }];
    const el = await fixture<LyraAgentWorkspace>(html`
      <lr-agent-workspace
        .messages=${messages}
        .fenceRenderers=${{ diagram: () => { throw boom; } }}
      ></lr-agent-workspace>
    `);
    const errors: unknown[] = [];
    el.addEventListener('lr-render-error', (event) => {
      errors.push(event.detail.error);
    });
    // Trigger render with a fresh throwing renderer once listener is attached.
    const nextBoom = new Error(`next-${mode}`);
    el.fenceRenderers = { diagram: () => { throw nextBoom; } };
    await waitUntil(() => errors.includes(nextBoom), `expected lr-render-error for ${mode}`);
    expect(errors).to.include(nextBoom);
  }
});

it('streams a message that has only text while its status is streaming', async () => {
  const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace streaming-render="plain" .messages=${[
    { id: 'answer', role: 'assistant', status: 'streaming', text: 'Partial' },
  ]}></lr-agent-workspace>`);
  const body = () => el.shadowRoot!.querySelector('lr-markdown') as HTMLElement & { streaming: boolean; streamingRender: string };
  expect([body().streaming, body().streamingRender]).to.deep.equal([true, 'plain']);
  el.messages = [{ id: 'answer', role: 'assistant', status: 'sent', text: 'Complete' }];
  await el.updateComplete;
  expect(body().streaming).to.equal(false);
});

it('keeps tool calls whose source and id only look alike when joined, and treats a blank source as none', async () => {
  const call = (sourceKey: string | undefined, id: string): ToolTimelineEntry =>
    ({ id, name: 'search', args: {}, status: 'pending', ...(sourceKey === undefined ? {} : { sourceKey }) });
  const el = await fixture<LyraAgentWorkspace>(html`
    <lr-agent-workspace .tools=${[call('a', 'b\u0000c'), call('a\u0000b', 'c'), call(undefined, 'd'), call(' ', 'd')]}></lr-agent-workspace>
  `);
  const timeline = el.shadowRoot!.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  expect(timeline.entries.map((entry) => entry.id)).to.deep.equal(['b\u0000c', 'c', 'd']);
});
