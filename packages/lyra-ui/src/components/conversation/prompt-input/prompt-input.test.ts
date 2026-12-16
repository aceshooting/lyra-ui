import { expect, fixture, html, oneEvent, waitUntil } from "@open-wc/testing";
import type { LyraAttachmentChip } from "../../media/attachment-chip/attachment-chip.class.js";
import type { LyraAttachmentTrigger } from '../../media/attachment-trigger/attachment-trigger.class.js';
import type { LyraChatComposer } from "../chat-composer/chat-composer.class.js";
import type { LyraMentionPopover } from "../../utility/mention-popover/mention-popover.class.js";
import { deepActiveElementIn } from '../../../internal/active-element.js';
import type {
  LyraPromptQueue,
  PromptQueueChangeDetail,
  PromptQueueItem,
} from '../prompt-queue/prompt-queue.class.js';
import type { LyraSourcePicker } from '../../retrieval/source-picker/source-picker.class.js';
import { sendKeys } from '@web/test-runner-commands';
import "../../lr-prompt-input.js";
import type {
  LyraPromptInput,
  LyraPromptInputAttachment,
} from "./prompt-input.class.js";
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-prompt-input', 'name');

interface PromptInputEditingFacade {
  readonly input: HTMLTextAreaElement | null;
  spellcheck: boolean;
  autocapitalize: string;
  autocorrect: boolean | string;
  wrap: "hard" | "soft" | "off";
  autocomplete: string;
  inputMode: string;
  enterKeyHint: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: "forward" | "backward" | "none" | null;
  select(): void;
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction?: "forward" | "backward" | "none"
  ): void;
  setRangeText(replacement: string): void;
  setRangeText(
    replacement: string,
    start: number,
    end: number,
    selectMode?: SelectionMode
  ): void;
}

it("sizes controls from a prompt-scoped control-width hook and ignores the generic one", async () => {
  const el = (await fixture(
    html`<lr-prompt-input
      style="inline-size: 900px; --lr-prompt-input-control-width: 301px; --lr-control-width: 111px"
      .modelCatalog=${["fast", "accurate"]}
    ></lr-prompt-input>`
  )) as LyraPromptInput;
  await el.updateComplete;
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"] > *')!;
  expect(getComputedStyle(control).flexBasis).to.equal("301px");
  expect(getComputedStyle(control).minWidth).to.equal("min(100%, 301px)");
});

it('centers the source disclosure content within its retained touch-target floor in RTL', async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      dir="rtl"
      .sources=${[{ id: 'guide', label: 'Guide' }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const summary = el.shadowRoot!.querySelector(
    '[part="sources-summary"]'
  ) as HTMLElement;
  const style = getComputedStyle(summary);

  expect(style.display).to.equal('flex');
  expect(style.alignItems).to.equal('center');
  expect(style.textAlign).to.equal('start');
  expect(summary.getBoundingClientRect().height >= parseFloat(style.minBlockSize)).to.be.true;
});

it("names the semantic group that owns the prompt option controls", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .modelCatalog=${[
        { id: "fast", label: "Fast" },
      ]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const controls = el.shadowRoot!.querySelector('[part="controls"]')!;
  expect(controls.getAttribute("role")).to.equal("group");
  expect(controls.getAttribute("aria-label")).to.equal("Prompt options");
});

it("does not count invalid-only model or voice catalogs as prompt option controls", async () => {
  const el = (await fixture(html`<lr-prompt-input
    .modelCatalog=${["", "   "]}
    .voiceCatalog=${[{ id: "", label: "Empty" }]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  expect(Boolean(el.shadowRoot!.querySelector('[part="controls"]'))).to.equal(false);
});

it("is deliberately event-submitted rather than a native successful form control", async () => {
  const form = (await fixture(html`
    <form>
      <lr-prompt-input
        name="prompt"
        .value=${"Summarize the report"}
      ></lr-prompt-input>
    </form>
  `)) as HTMLFormElement;
  const element = form.querySelector("lr-prompt-input") as LyraPromptInput;

  expect(new FormData(form).has("prompt")).to.be.false;
  expect("getForm" in element).to.be.false;
});

it("keeps a definite flex-basis when --lr-prompt-input-control-width is unset", async () => {
  const el = (await fixture(
    html`<lr-prompt-input
      .modelCatalog=${["fast", "accurate"]}
    ></lr-prompt-input>`
  )) as LyraPromptInput;
  await el.updateComplete;
  const control = el.shadowRoot!.querySelector(
    '[part="controls"] > *'
  ) as HTMLElement;
  expect(control != null, "expected at least one rendered control").to.equal(
    true
  );
  // Without a fallback, an unset custom property makes the declaration invalid at
  // computed-value time, which invalidates the whole `flex` shorthand declaration and falls the
  // basis back to its initial `auto` -- a definite length here proves the fallback took effect.
  expect(getComputedStyle(control).flexBasis).to.not.equal("auto");
  // Same failure mode, but for the sibling min-inline-size declaration: only the cssText source
  // was previously asserted for this one, never the rendered/computed effect.
  expect(getComputedStyle(control).minWidth).to.not.equal("auto");
});

it("does not inflate a control to the row-mode flex-basis height once the narrow breakpoint flips controls to a column", async () => {
  const el = (await fixture(
    html`<lr-prompt-input
      style="inline-size: 300px"
      .modelCatalog=${["fast", "accurate"]}
    ></lr-prompt-input>`
  )) as LyraPromptInput;
  await el.updateComplete;
  const control = el.shadowRoot!.querySelector(
    '[part="controls"] > *'
  ) as HTMLElement;
  expect(control != null, "expected at least one rendered control").to.equal(
    true
  );
  // In row mode `flex: 1 1 var(--lr-prompt-input-control-width, ...)` gives the control a
  // 12rem (192px) *width* basis. Below the 319.98px container breakpoint, [part='controls']
  // flips to flex-direction: column -- in a column flex container flex-basis sets the *height*
  // basis instead, so the same declaration would balloon the control to ~192px tall unless the
  // narrow-breakpoint rule also resets it.
  expect(control.getBoundingClientRect().height).to.be.lessThan(100);
});

it("composes attachments, model, voice, sources, queue, and the chat composer", async () => {
  const el = (await fixture(html`<lr-prompt-input
    .attachments=${[
      {
        attachmentId: "doc-1",
        name: "report.pdf",
        mimeType: "application/pdf",
      },
    ]}
    .modelCatalog=${["fast", "accurate"]}
    .voiceCatalog=${["calm", "bright"]}
    .sources=${[{ id: "doc-1", label: "Report" }]}
    .queue=${[{ id: "q1", value: "Follow up" }]}
  ></lr-prompt-input>`)) as LyraPromptInput;

  expect(el.shadowRoot!.querySelectorAll("lr-chat-composer")).to.have.lengthOf(
    1
  );
  expect(
    el.shadowRoot!.querySelectorAll("lr-attachment-chip")
  ).to.have.lengthOf(1);
  expect(el.shadowRoot!.querySelectorAll("lr-model-select")).to.have.lengthOf(
    1
  );
  expect(el.shadowRoot!.querySelectorAll("lr-voice-picker")).to.have.lengthOf(
    1
  );
  expect(el.shadowRoot!.querySelectorAll("lr-source-picker")).to.have.lengthOf(
    1
  );
  expect(el.shadowRoot!.querySelectorAll("lr-prompt-queue")).to.have.lengthOf(
    1
  );
  const voiceChanged = oneEvent(el, "lr-voice-change");
  el.shadowRoot!.querySelector("lr-voice-picker")!.dispatchEvent(
    new CustomEvent("lr-change", {
      bubbles: true,
      composed: true,
      detail: { value: "bright", inCatalog: true },
    })
  );
  expect((await voiceChanged).detail).to.deep.equal({
    value: "bright",
    inCatalog: true,
  });
});

it('forwards opaque canonical prompt-queue metadata through actual child requests', async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .queue=${[{ id: 'safe', value: 'Safe rendered queue' }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const queue = el.shadowRoot!.querySelector('lr-prompt-queue') as HTMLElement & {
    items: readonly PromptQueueItem[];
    updateComplete: Promise<unknown>;
  };
  const plainMetadata = { source: 'plain' };
  let metadataReflections = 0;
  const hostileMetadata = new Proxy(
    { source: 'hostile' },
    {
      ownKeys(): never[] {
        metadataReflections += 1;
        throw new Error('the wrapper must not inspect opaque queue metadata');
      },
    },
  );
  queue.items = [
    { id: 'plain', value: 'Plain metadata', metadata: plainMetadata },
    { id: 'hostile', value: 'Hostile forwarded item', metadata: hostileMetadata },
  ];
  await queue.updateComplete;

  const sent = oneEvent(el, 'lr-send-now');
  queue.shadowRoot!
    .querySelector<HTMLElement>('[data-id="hostile"] [data-action="send"]')!
    .click();
  const sentEvent = (await sent) as CustomEvent<{ item: PromptQueueItem } | null>;
  expect(sentEvent.detail === null).to.equal(false);
  if (sentEvent.detail === null) return;
  expect(sentEvent.detail.item.metadata === hostileMetadata).to.equal(true);

  const changed = oneEvent(el, 'lr-queue-change');
  queue.shadowRoot!
    .querySelector<HTMLElement>('[data-id="hostile"] lr-textarea')!
    .dispatchEvent(new CustomEvent('lr-input', {
      bubbles: true,
      composed: true,
      detail: { value: 'Updated hostile metadata' },
    }));
  const changedEvent = (await changed) as CustomEvent<PromptQueueChangeDetail | null>;
  expect(changedEvent.detail === null).to.equal(false);
  if (changedEvent.detail === null) return;
  expect(changedEvent.detail.items[0]?.metadata === plainMetadata).to.equal(
    true
  );
  expect(changedEvent.detail.items[1]?.metadata === hostileMetadata).to.equal(
    true
  );
  expect(metadataReflections).to.equal(0);
});

it("composes canonical start/end slots and restores generated fallbacks live", async () => {
  const el = (await fixture(html`
    <lr-prompt-input>
      <button id="start" slot="start" type="button">Start</button>
      <button id="end" slot="end" type="button">End</button>
    </lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const startSlot =
    el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!;
  const endSlot =
    el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="end"]')!;
  const composerStartSlot =
    composer.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!;
  const composerEndSlot =
    composer.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="end"]')!;

  expect(startSlot.assignedElements().map((item) => item.id)).to.deep.equal([
    "start",
  ]);
  expect(endSlot.assignedElements().map((item) => item.id)).to.deep.equal([
    "end",
  ]);
  expect(
    composerStartSlot
      .assignedElements()
      .map((item) => item.getAttribute("part"))
  ).to.deep.equal(["start"]);
  expect(
    composerEndSlot.assignedElements().map((item) => item.getAttribute("name"))
  ).to.deep.equal(["end"]);
  // The generated trigger remains as fallback DOM but is not assigned while author content wins.
  // Testing slot assignment avoids mistaking fallback markup for rendered content.
  expect(startSlot.assignedElements()).to.have.lengthOf(1);
  expect(
    composer.shadowRoot!.querySelectorAll('[part="action-button"]').length
  ).to.equal(0);

  const changed = oneEvent(startSlot, "slotchange");
  el.querySelector("#start")!.remove();
  await changed;
  await el.updateComplete;
  await composer.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll("lr-attachment-trigger").length
  ).to.equal(1);

  el.querySelector("#end")!.remove();
  await waitUntil(
    () =>
      composer.shadowRoot!.querySelectorAll('[part="action-button"]').length ===
      1
  );
});

it("detects mention triggers, anchors the popover to the real textarea, and inserts a selection", async () => {
  const el = (await fixture(html`<lr-prompt-input
    .mentionItems=${[
      { suggestionId: "ada", label: "Ada", description: "Engineering" },
      { suggestionId: "adam", label: "Adam", description: "Research" },
      { suggestionId: "adara", label: "Adara" },
      { suggestionId: "adrian", label: "Adrian" },
    ]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  composer.value = "Hello @ad";
  await composer.updateComplete;
  expect(composer.input?.tagName).to.equal("TEXTAREA");
  composer.selectionStart = composer.value.length;
  composer.selectionEnd = composer.value.length;
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  await popover.updateComplete;
  expect(popover.open).to.be.true;
  expect(popover.query).to.equal("ad");
  expect(popover.anchor?.tagName).to.equal("TEXTAREA");
  expect(composer.input?.hasAttribute("role")).to.be.false;
  expect(composer.input?.hasAttribute("aria-expanded")).to.be.false;
  expect(composer.input?.hasAttribute("aria-controls")).to.be.false;
  expect(composer.input?.hasAttribute("aria-activedescendant")).to.be.false;
  expect(composer.input?.getAttribute("aria-haspopup")).to.equal("listbox");
  expect(composer.input?.getAttribute("aria-autocomplete")).to.equal("list");

  // Real option focus waits for the deferred positioning runtime to place the listbox.
  await waitUntil(() => {
    const listbox = popover.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]');
    return !!listbox?.style.left && getComputedStyle(listbox).visibility === 'visible';
  }, 'the mention listbox is positioned before keyboard navigation', { timeout: 5000 });
  await focusByKeyboard(composer.input!);
  const firstArrow = new KeyboardEvent("keydown", {
    key: "ArrowUp",
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  composer.input!.dispatchEvent(firstArrow);
  await waitUntil(() => {
    return (popover.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id'] === "ada";
  });
  expect(firstArrow.defaultPrevented).to.be.true;
  expect((popover.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('ada');

  const optionArrow = new KeyboardEvent("keydown", {
    key: "ArrowDown",
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  popover.shadowRoot!.activeElement!.dispatchEvent(optionArrow);
  await waitUntil(() => {
    return (popover.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id'] === "adam";
  });
  expect(optionArrow.defaultPrevented).to.be.true;
  expect((popover.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('adam');

  const selected = oneEvent(el, "lr-mention-select");
  popover.dispatchEvent(
    new CustomEvent("lr-mention-select", {
      bubbles: true,
      composed: true,
      detail: { suggestionId: "ada", index: 0, label: "Ada" },
    })
  );
  const event = (await selected) as CustomEvent<{
    suggestionId: string;
    index: number;
    label: string;
    trigger: "@";
  }>;
  expect(event.detail).to.deep.equal({
    suggestionId: "ada",
    index: 0,
    label: "Ada",
    trigger: "@",
  });
  expect(el.value).to.equal("Hello @Ada ");
});

it('opens no suggestion session for a trigger whose item list is empty', async () => {
  const el = (await fixture(html`
    <lr-prompt-input .mentionItems=${[]} .commandItems=${[{ suggestionId: 'summarize', label: 'Summarize' }]}></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as LyraChatComposer;
  const textarea = composer.input!;

  textarea.value = '@a';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  const popovers = [...el.shadowRoot!.querySelectorAll<LyraMentionPopover>('lr-mention-popover')];
  expect(popovers.some((popover) => popover.open)).to.equal(false);

  textarea.value = '/s';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  const commandPopover = el.shadowRoot!.querySelector('lr-mention-popover') as LyraMentionPopover;
  await commandPopover.updateComplete;
  expect(commandPopover.open).to.equal(true);
});

it('closes a textarea mention instead of treating another prompt control as focus ownership', async () => {
  const el = (await fixture(html`
    <lr-prompt-input .mentionItems=${[{ suggestionId: 'ada', label: 'Ada' }]}></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as LyraChatComposer;
  const textarea = composer.input!;
  const attachment = el.shadowRoot!.querySelector('lr-attachment-trigger') as LyraAttachmentTrigger;
  await attachment.updateComplete;
  // The attach control is a composed <lr-icon-button>; focusing the host lands on its own native
  // control, one shadow boundary deeper, so that is the node the focus assertion below names.
  const attachmentTrigger = attachment.shadowRoot!.querySelector('[part="menu-trigger"]') as HTMLElement;
  const attachmentButton = attachmentTrigger.shadowRoot!.querySelector('[part~="button"]') as HTMLButtonElement;
  textarea.value = '@a';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector('lr-mention-popover') as LyraMentionPopover;
  await popover.updateComplete;
  expect(popover.open).to.equal(true);
  let optionFocusCount = 0;
  popover.shadowRoot!.addEventListener('focusin', () => {
    optionFocusCount += 1;
  });

  textarea.focus();
  textarea.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  attachmentButton.focus();
  expect(deepActiveElementIn(document)?.getAttribute('part')).to.equal('base button');
  await waitUntil(() => !popover.open, 'the prompt did not close its mention session after attachment focus');
  await el.updateComplete;
  await popover.updateComplete;

  expect(popover.open).to.equal(false);
  expect(optionFocusCount).to.equal(0);
  expect(popover.shadowRoot!.activeElement === null).to.equal(true);
});

it('keeps an adopted textarea-to-popover Arrow transfer in its owner realm', async () => {
  const el = (await fixture(html`
    <lr-prompt-input .mentionItems=${[{ suggestionId: 'ada', label: 'Ada' }]}></lr-prompt-input>
  `)) as LyraPromptInput;
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const ownerDocument = frame.contentDocument!;
  const ownerWindow = frame.contentWindow!;

  try {
    ownerDocument.body.append(ownerDocument.adoptNode(el));
    await el.updateComplete;
    const composer = el.shadowRoot!.querySelector('lr-chat-composer') as LyraChatComposer;
    await composer.updateComplete;
    const textarea = composer.input!;
    textarea.value = '@a';
    textarea.setSelectionRange(2, 2);
    textarea.dispatchEvent(new ownerWindow.Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector('lr-mention-popover') as LyraMentionPopover;
    await popover.updateComplete;
    expect(popover.open).to.equal(true);

    const initialGeneration = (
      el as unknown as { suggestionNavigationGeneration: number }
    ).suggestionNavigationGeneration;
    // Adoption opens a new positioning session in the destination document.
    await waitUntil(() => {
      const listbox = popover.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]');
      return !!listbox?.style.left && ownerWindow.getComputedStyle(listbox).visibility === 'visible';
    }, 'the adopted mention listbox is positioned before keyboard navigation', { timeout: 5000 });
    await focusByKeyboard(textarea);
    const arrow = new ownerWindow.KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    textarea.dispatchEvent(arrow);
    await waitUntil(() => {
      return (popover.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id'] === 'ada';
    });
    await el.updateComplete;
    await popover.updateComplete;

    expect(arrow.defaultPrevented).to.equal(true);
    expect((el as unknown as { suggestionNavigationGeneration: number }).suggestionNavigationGeneration)
      .to.equal(initialGeneration + 1);
    expect(popover.open).to.equal(true);
    expect(
      (deepActiveElementIn(ownerDocument) as HTMLElement | null)?.dataset['id'],
    ).to.equal('ada');
    expect((popover.shadowRoot!.activeElement as HTMLElement | null)?.tabIndex).to.equal(0);
  } finally {
    el.remove();
    frame.remove();
  }
});

it('owns and restores authored textarea ARIA while an Escape-dismissed multiline mention is open', async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[
        { suggestionId: 'ada', label: 'Ada' },
        { suggestionId: 'adam', label: 'Adam' },
      ]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    'lr-chat-composer'
  ) as LyraChatComposer;
  const textarea = composer.input!;
  textarea.setAttribute('role', 'searchbox');
  textarea.setAttribute('aria-expanded', 'false');
  textarea.setAttribute('aria-haspopup', 'grid');
  textarea.setAttribute('aria-autocomplete', 'both');
  textarea.setAttribute('aria-controls', 'author-results');
  textarea.setAttribute('aria-activedescendant', 'author-active');
  textarea.value = 'First line\n@ad';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    'lr-mention-popover'
  ) as LyraMentionPopover;
  await popover.updateComplete;

  expect(popover.open).to.equal(true);
  expect(textarea.hasAttribute('role')).to.equal(false);
  expect(textarea.hasAttribute('aria-expanded')).to.equal(false);
  expect(textarea.getAttribute('aria-haspopup')).to.equal('listbox');
  expect(textarea.getAttribute('aria-autocomplete')).to.equal('list');
  expect(textarea.hasAttribute('aria-controls')).to.equal(false);
  expect(textarea.hasAttribute('aria-activedescendant')).to.equal(false);

  textarea.focus();
  const escape = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  textarea.dispatchEvent(escape);
  await waitUntil(() => !popover.open);
  await el.updateComplete;
  await popover.updateComplete;

  expect(escape.defaultPrevented).to.equal(true);
  expect(composer.shadowRoot!.activeElement === textarea).to.equal(true);
  expect(textarea.selectionStart).to.equal(textarea.value.length);
  expect(textarea.selectionEnd).to.equal(textarea.value.length);
  expect(textarea.getAttribute('role')).to.equal('searchbox');
  expect(textarea.getAttribute('aria-expanded')).to.equal('false');
  expect(textarea.getAttribute('aria-haspopup')).to.equal('grid');
  expect(textarea.getAttribute('aria-autocomplete')).to.equal('both');
  expect(textarea.getAttribute('aria-controls')).to.equal('author-results');
  expect(textarea.getAttribute('aria-activedescendant')).to.equal('author-active');
});

it('commits a multiline mention with Enter before the composed textarea can submit, then restores its caret', async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: 'ada', label: 'Ada' }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    'lr-chat-composer'
  ) as LyraChatComposer;
  const textarea = composer.input!;
  textarea.value = 'First line\n@a';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    'lr-mention-popover'
  ) as LyraMentionPopover;
  await popover.updateComplete;
  let submissions = 0;
  el.addEventListener('lr-submit', () => {
    submissions += 1;
  });

  textarea.focus();
  const enter = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  textarea.dispatchEvent(enter);
  await waitUntil(() => el.value === 'First line\n@Ada ');
  await composer.updateComplete;

  expect(enter.defaultPrevented).to.equal(true);
  expect(submissions).to.equal(0);
  expect(composer.shadowRoot!.activeElement === textarea).to.equal(true);
  expect(composer.selectionStart).to.equal('First line\n@Ada '.length);
  expect(composer.selectionEnd).to.equal('First line\n@Ada '.length);
});

it('commits a multiline mention with Tab before the composed textarea can submit, then restores its caret', async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: 'ada', label: 'Ada' }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    'lr-chat-composer'
  ) as LyraChatComposer;
  const textarea = composer.input!;
  textarea.value = 'First line\n@a';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    'lr-mention-popover'
  ) as LyraMentionPopover;
  await popover.updateComplete;
  let submissions = 0;
  el.addEventListener('lr-submit', () => {
    submissions += 1;
  });

  textarea.focus();
  const tab = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  textarea.dispatchEvent(tab);
  await waitUntil(() => el.value === 'First line\n@Ada ');
  await composer.updateComplete;

  expect(tab.defaultPrevented).to.equal(true);
  expect(submissions).to.equal(0);
  expect(composer.shadowRoot!.activeElement === textarea).to.equal(true);
  expect(composer.selectionStart).to.equal('First line\n@Ada '.length);
  expect(composer.selectionEnd).to.equal('First line\n@Ada '.length);
});

it('commits a multiline mention through the option pointer path without moving focus or submitting', async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: 'ada', label: 'Ada' }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    'lr-chat-composer'
  ) as LyraChatComposer;
  const textarea = composer.input!;
  textarea.value = 'First line\n@a';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    'lr-mention-popover'
  ) as LyraMentionPopover;
  await popover.updateComplete;
  const option = popover.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
  let submissions = 0;
  el.addEventListener('lr-submit', () => {
    submissions += 1;
  });

  textarea.focus();
  const mouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  option.dispatchEvent(mouseDown);
  option.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await waitUntil(() => el.value === 'First line\n@Ada ');
  await composer.updateComplete;

  expect(mouseDown.defaultPrevented).to.equal(true);
  expect(submissions).to.equal(0);
  expect(composer.shadowRoot!.activeElement === textarea).to.equal(true);
  expect(composer.selectionStart).to.equal('First line\n@Ada '.length);
  expect(composer.selectionEnd).to.equal('First line\n@Ada '.length);
});

it("does not overwrite a controlled caret after suggestion selection", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  composer.value = "Hello @ad";
  await composer.updateComplete;
  composer.setSelectionRange(composer.value.length, composer.value.length);
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  await popover.updateComplete;

  el.addEventListener(
    "lr-input",
    () => {
      el.value = "Controlled replacement";
      composer.value = "Controlled replacement";
      el.setSelectionRange(3, 3);
    },
    { once: true }
  );
  popover.dispatchEvent(
    new CustomEvent("lr-mention-select", {
      bubbles: true,
      composed: true,
      detail: { suggestionId: "ada", index: 0, label: "Ada" },
    })
  );
  await el.updateComplete;
  await composer.updateComplete;
  await Promise.resolve();

  expect(el.value).to.equal("Controlled replacement");
  expect(composer.value).to.equal("Controlled replacement");
  expect(composer.selectionStart).to.equal(3);
  expect(composer.selectionEnd).to.equal(3);
});

it("restores the caret after a mention insert when a controlled host echoes the same value", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector("lr-chat-composer") as LyraChatComposer;
  composer.value = "Hello @ad world";
  await composer.updateComplete;
  composer.setSelectionRange(9, 9);
  composer.dispatchEvent(
    new CustomEvent("lr-input", { bubbles: true, composed: true, detail: { value: composer.value } })
  );
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector("lr-mention-popover") as LyraMentionPopover;
  await popover.updateComplete;

  el.addEventListener("lr-input", (event) => {
    el.value = (event as CustomEvent<{ value: string }>).detail.value;
  }, { once: true });
  popover.dispatchEvent(
    new CustomEvent("lr-mention-select", {
      bubbles: true,
      composed: true,
      detail: { suggestionId: "ada", index: 0, label: "Ada" },
    })
  );
  await el.updateComplete;
  await composer.updateComplete;
  await Promise.resolve();

  expect(el.value).to.equal("Hello @Ada  world");
  expect(composer.selectionStart).to.equal(11);
});

it("keeps its composed queue and source collections stable while the prompt changes", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .queue=${[{ id: "q1", value: "next" }]}
      .sources=${[{ id: "s1", label: "Source" }]}
      .selectedSourceIds=${["s1"]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const queue = el.shadowRoot!.querySelector("lr-prompt-queue") as HTMLElement & { items: unknown };
  const picker = el.shadowRoot!.querySelector("lr-source-picker") as HTMLElement & {
    sources: unknown;
    selectedSourceIds: unknown;
  };
  const before = [queue.items, picker.sources, picker.selectedSourceIds];
  el.value = "typed";
  await el.updateComplete;
  const after = [queue.items, picker.sources, picker.selectedSourceIds];
  expect(after.map((value, index) => value === before[index])).to.deep.equal([true, true, true]);
});

it("recognizes slash commands and clears suggestions after ordinary input", async () => {
  const el = (await fixture(
    html`<lr-prompt-input></lr-prompt-input>`
  )) as LyraPromptInput;
  el.commandItems = [
    { suggestionId: "summarize", label: "Summarize", insertText: "summary" },
  ];
  await el.updateComplete;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;

  composer.value = "/summ";
  await composer.updateComplete;
  composer.selectionStart = composer.value.length;
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  await popover.updateComplete;
  expect(popover.open).to.be.true;
  expect(popover.query).to.equal("summ");

  composer.value = "ordinary text";
  await composer.updateComplete;
  composer.selectionStart = composer.value.length;
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  await popover.updateComplete;
  expect(popover.open).to.be.false;

  composer.value = "/summ";
  await composer.updateComplete;
  composer.selectionStart = composer.value.length;
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  await popover.updateComplete;
  const selected = oneEvent(el, "lr-mention-select");
  popover.dispatchEvent(
    new CustomEvent("lr-mention-select", {
      bubbles: true,
      composed: true,
      detail: { suggestionId: "summarize", index: 0, label: "Summarize" },
    })
  );
  expect(
    (
      (await selected) as CustomEvent<{
        suggestionId: string;
        index: number;
        label: string;
        trigger: "/";
      }>
    ).detail
  ).to.deep.equal({
    suggestionId: "summarize",
    index: 0,
    label: "Summarize",
    trigger: "/",
  });
  expect(el.value).to.equal("/summary ");
});

it("preserves the filtered occurrence index when suggestion identifiers repeat", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[
        { suggestionId: "person", label: "Ada One", insertText: "first" },
        { suggestionId: "person", label: "Ada Two", insertText: "second" },
      ]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  composer.value = "@";
  await composer.updateComplete;
  composer.setSelectionRange(1, 1);
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: "@" },
    })
  );
  await el.updateComplete;
  await popover.updateComplete;

  const selected = oneEvent(el, "lr-mention-select");
  popover.dispatchEvent(
    new CustomEvent("lr-mention-select", {
      bubbles: true,
      composed: true,
      detail: { suggestionId: "person", index: 1, label: "Ada Two" },
    })
  );

  const detail = (
    (await selected) as CustomEvent<{
      suggestionId: string;
      index: number;
      label: string;
      trigger: "@";
    }>
  ).detail;
  expect(detail).to.deep.equal({
    suggestionId: "person",
    index: 1,
    label: "Ada Two",
    trigger: "@",
  });
  expect(el.value).to.equal("@second ");
});

it("invalidates a suggestion session when the controlled value changes", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  composer.value = "Hello @ad";
  await composer.updateComplete;
  composer.selectionStart = composer.value.length;
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  expect(popover.open).to.be.true;

  el.value = "Controlled replacement";
  await el.updateComplete;
  await popover.updateComplete;
  expect(popover.open).to.be.false;

  popover.dispatchEvent(
    new CustomEvent("lr-mention-select", {
      bubbles: true,
      composed: true,
      detail: { suggestionId: "ada", index: 0, label: "Ada" },
    })
  );
  expect(el.value).to.equal("Controlled replacement");
});

it("invalidates a suggestion session when its public item collection changes", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  composer.value = "@a";
  await composer.updateComplete;
  composer.selectionStart = composer.value.length;
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  expect(popover.open).to.be.true;

  el.mentionItems = [{ suggestionId: "bea", label: "Bea" }];
  await el.updateComplete;
  await popover.updateComplete;
  expect(popover.open).to.be.false;
});

it("does not revive a stale suggestion session after disable and re-enable", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  composer.value = "@a";
  await composer.updateComplete;
  composer.selectionStart = composer.value.length;
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: composer.value },
    })
  );
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;

  el.disabled = true;
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  await popover.updateComplete;

  expect(popover.open).to.be.false;
});

it("closes suggestions when focus leaves the prompt and popover composite", async () => {
  const wrapper = await fixture(html`<div>
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
    ></lr-prompt-input>
    <button id="outside" type="button">Outside</button>
  </div>`);
  const el = wrapper.querySelector("lr-prompt-input") as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  composer.value = "@a";
  await composer.updateComplete;
  composer.setSelectionRange(2, 2);
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: "@a" },
    })
  );
  await el.updateComplete;
  await popover.updateComplete;
  expect(popover.open).to.be.true;

  composer.focus();
  (wrapper.querySelector("#outside") as HTMLButtonElement).focus();
  await waitUntil(() => !popover.open);
});

it("does not transfer suggestion focus after an outside control takes ownership", async () => {
  const wrapper = await fixture(html`<div>
    <lr-prompt-input
      .mentionItems=${[
        { suggestionId: "ada", label: "Ada" },
        { suggestionId: "bea", label: "Bea" },
      ]}
    ></lr-prompt-input>
    <button id="outside" type="button">Outside</button>
  </div>`);
  const el = wrapper.querySelector("lr-prompt-input") as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  composer.value = "@";
  await composer.updateComplete;
  composer.setSelectionRange(1, 1);
  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: "@" },
    })
  );
  await el.updateComplete;
  await popover.updateComplete;

  let transfers = 0;
  let guardedAfterOwnershipChanged = false;
  const outside = wrapper.querySelector("#outside") as HTMLButtonElement;
  popover.focusActiveOption = async (options = {}) => {
    transfers += 1;
    outside.focus();
    guardedAfterOwnershipChanged = options.ownsFocus?.() === false;
    return false;
  };
  composer.focus();
  composer.input!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  await waitUntil(() => transfers === 1);

  expect(document.activeElement === outside).to.be.true;
  expect(guardedAfterOwnershipChanged).to.be.true;
});

it("stops the popover-owned lr-mention-close event from leaking past the prompt input as a raw event", async () => {
  // <lr-mention-popover>'s own lr-mention-close (bubbles + composed, emitted from its updated()
  // whenever `open` transitions true -> false, e.g. Escape) reaches the prompt input's
  // shadow-internal listener and, unless that listener stops it, keeps bubbling right past the
  // prompt input host -- lr-prompt-input never re-declares or re-emits lr-mention-close itself,
  // so an ancestor listening for it would otherwise see the popover's raw event under an
  // undocumented name.
  const wrapper = await fixture(html`<div>
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
    ></lr-prompt-input>
  </div>`);
  const el = wrapper.querySelector("lr-prompt-input") as LyraPromptInput;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;

  let leaked = 0;
  wrapper.addEventListener("lr-mention-close", () => leaked++);

  popover.dispatchEvent(
    new CustomEvent("lr-mention-close", { bubbles: true, composed: true })
  );

  expect(
    leaked,
    "the popover-owned lr-mention-close must not leak past the prompt input"
  ).to.equal(0);
});

it("forwards composer submit and stop events from its own host", async () => {
  const el = (await fixture(
    html`<lr-prompt-input value="Question"></lr-prompt-input>`
  )) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector("lr-chat-composer")!;

  const submit = oneEvent(el, "lr-submit");
  composer.dispatchEvent(
    new CustomEvent("lr-submit", {
      bubbles: true,
      composed: true,
      detail: { value: "Question" },
    })
  );
  expect(
    ((await submit) as CustomEvent<{ value: string }>).detail.value
  ).to.equal("Question");

  const stop = oneEvent(el, "lr-stop");
  composer.dispatchEvent(
    new CustomEvent("lr-stop", { bubbles: true, composed: true })
  );
  await stop;
});

it("emits attachment additions and removals as controlled requests", async () => {
  const el = (await fixture(html`<lr-prompt-input
    .attachments=${[{ attachmentId: "doc-1", name: "report.pdf" }]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  const file = new File(["hello"], "hello.txt", { type: "text/plain" });
  const added = oneEvent(el, "lr-attachments-add");
  el.shadowRoot!.querySelector("lr-attachment-trigger")!.dispatchEvent(
    new CustomEvent("lr-files", {
      bubbles: true,
      composed: true,
      detail: { capability: "files", files: [file] },
    })
  );
  expect(
    ((await added) as CustomEvent<{ files: File[] }>).detail.files[0]?.name
  ).to.equal("hello.txt");

  const removed = oneEvent(el, "lr-attachment-remove");
  el.shadowRoot!.querySelector("lr-attachment-chip")!.dispatchEvent(
    new CustomEvent("lr-remove", {
      bubbles: true,
      composed: true,
      detail: { attachmentId: "doc-1" },
    })
  );
  expect(
    ((await removed) as CustomEvent<{ attachmentId: string }>).detail
      .attachmentId
  ).to.equal("doc-1");
});

it("translates composed control events from its host without leaking the raw child events", async () => {
  const el = (await fixture(html`<lr-prompt-input
    .attachments=${[
      {
        attachmentId: "doc-1",
        name: "report.pdf",
        mimeType: "application/pdf",
        uri: "https://example.test/report.pdf",
      },
    ]}
    .modelCatalog=${["fast"]}
    .sources=${[{ id: "doc-1", label: "Report" }]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  const modelSelect = el.shadowRoot!.querySelector("lr-model-select")!;
  const sourcePicker = el.shadowRoot!.querySelector("lr-source-picker")!;
  const attachment = el.shadowRoot!.querySelector("lr-attachment-chip")!;

  let leakedModelChanges = 0;
  el.addEventListener("lr-change", () => leakedModelChanges++);
  const modelChanged = oneEvent(el, "lr-model-change");
  modelSelect.dispatchEvent(
    new CustomEvent("lr-change", {
      bubbles: true,
      composed: true,
      detail: { value: "fast", inCatalog: true },
    })
  );
  const modelEvent = (await modelChanged) as CustomEvent<{
    value: string;
    inCatalog: boolean;
  }>;
  expect(modelEvent.target === el).to.be.true;
  expect(modelEvent.detail).to.deep.equal({ value: "fast", inCatalog: true });
  expect(leakedModelChanges).to.equal(0);

  const sourceTargets: string[] = [];
  el.addEventListener("lr-sources-change", (event) => {
    sourceTargets.push((event.target as Element).tagName);
  });
  let leakedSelection = 0;
  el.addEventListener("lr-selection-change", () => leakedSelection++);
  sourcePicker.dispatchEvent(
    new CustomEvent("lr-selection-change", {
      bubbles: true,
      composed: true,
      detail: { selectedSourceIds: ['doc-1'] },
    })
  );
  expect(sourceTargets).to.deep.equal(["LR-PROMPT-INPUT"]);
  expect(leakedSelection).to.equal(0);

  const previewed = oneEvent(el, "lr-attachment-preview-request");
  const previewRequest = new CustomEvent("lr-preview-request", {
    bubbles: true,
    composed: true,
    cancelable: true,
    detail: {
      attachmentId: "doc-1",
      name: "report.pdf",
      mimeType: "application/pdf",
      src: "https://example.test/report.pdf",
    },
  });
  attachment.dispatchEvent(previewRequest);
  const previewEvent = (await previewed) as CustomEvent<{
    attachmentId: string;
    src: string;
  }>;
  expect(previewEvent.target === el).to.be.true;
  expect(previewEvent.detail.attachmentId).to.equal("doc-1");
  expect(previewEvent.detail.src).to.equal("https://example.test/report.pdf");
});

it("propagates a host preview-request veto back to the attachment chip request", async () => {
  const el = (await fixture(html`<lr-prompt-input
    .attachments=${[
      {
        attachmentId: "doc-1",
        name: "report.pdf",
        mimeType: "application/pdf",
        uri: "https://example.test/report.pdf",
      },
    ]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  const attachment = el.shadowRoot!.querySelector("lr-attachment-chip")!;
  el.addEventListener(
    "lr-attachment-preview-request",
    (event) => event.preventDefault(),
    { once: true }
  );
  const request = new CustomEvent("lr-preview-request", {
    bubbles: true,
    composed: true,
    cancelable: true,
    detail: {
      attachmentId: "doc-1",
      name: "report.pdf",
      mimeType: "application/pdf",
      src: "https://example.test/report.pdf",
    },
  });

  expect(attachment.dispatchEvent(request)).to.be.false;
  expect(request.defaultPrevented).to.be.true;
});

it("contains auxiliary native input/change events and publishes one primary editing pair", async () => {
  const wrapper = await fixture(html`<div>
    <lr-prompt-input .modelCatalog=${["fast"]}></lr-prompt-input>
  </div>`);
  const el = wrapper.querySelector("lr-prompt-input") as LyraPromptInput;
  const modelSelect = el.shadowRoot!.querySelector("lr-model-select")!;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.input!;
  const nativeInputs: InputEvent[] = [];
  const nativeChanges: Event[] = [];
  let prefixedInputs = 0;
  let prefixedChanges = 0;
  wrapper.addEventListener("input", (event) =>
    nativeInputs.push(event as InputEvent)
  );
  wrapper.addEventListener("change", (event) => nativeChanges.push(event));
  el.addEventListener("lr-input", () => prefixedInputs++);
  el.addEventListener("lr-change", () => prefixedChanges++);

  modelSelect.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      composed: true,
      data: "auxiliary",
      inputType: "insertText",
    })
  );
  modelSelect.dispatchEvent(
    new Event("change", { bubbles: true, composed: true })
  );
  expect(nativeInputs).to.have.lengthOf(0);
  expect(nativeChanges).to.have.lengthOf(0);

  textarea.value = "primary";
  textarea.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      composed: true,
      data: "y",
      inputType: "insertText",
    })
  );
  textarea.dispatchEvent(
    new Event("change", { bubbles: true, composed: true })
  );

  expect(nativeInputs).to.have.lengthOf(1);
  expect(nativeInputs[0]).to.be.instanceOf(InputEvent);
  expect(nativeInputs[0]?.target === el).to.be.true;
  expect(nativeInputs[0]?.data).to.equal("y");
  expect(nativeChanges).to.have.lengthOf(1);
  expect(nativeChanges[0]?.target === el).to.be.true;
  expect(prefixedInputs).to.equal(1);
  expect(prefixedChanges).to.equal(1);
});

it("blocks a genuine child event when capture disables the prompt in the same dispatch", async () => {
  const el = (await fixture(html`
    <lr-prompt-input .modelCatalog=${["fast"]}></lr-prompt-input>
  `)) as LyraPromptInput;
  const modelSelect = el.shadowRoot!.querySelector("lr-model-select")!;
  let modelChanges = 0;
  el.addEventListener("lr-model-change", () => modelChanges++);
  el.addEventListener(
    "lr-change",
    () => {
      el.disabled = true;
    },
    { capture: true, once: true }
  );

  modelSelect.dispatchEvent(
    new CustomEvent("lr-change", {
      bubbles: true,
      composed: true,
      detail: { value: "fast", inCatalog: true },
    })
  );

  expect(el.disabled).to.be.true;
  expect(modelChanges).to.equal(0);
});

it("forwards attachment lifecycle state and exposes a translated retry request", async () => {
  const attachments: LyraPromptInputAttachment[] = [
    {
      attachmentId: "failed-doc",
      name: "failed.pdf",
      status: "error",
    },
    {
      attachmentId: "uploading-doc",
      name: "uploading.pdf",
      status: "uploading",
      progress: 42,
    },
  ];
  const el = (await fixture(html`<lr-prompt-input
    .attachments=${attachments}
  ></lr-prompt-input>`)) as LyraPromptInput;
  const chips = Array.from(
    el.shadowRoot!.querySelectorAll("lr-attachment-chip")
  ) as LyraAttachmentChip[];
  const failed = chips[0]!;
  const uploading = chips[1]!;
  await Promise.all(chips.map((chip) => chip.updateComplete));

  expect(failed.status).to.equal("error");
  expect(uploading.status).to.equal("uploading");
  expect(uploading.progress).to.equal(42);
  expect(
    uploading
      .shadowRoot!.querySelector('[part="progress"]')
      ?.getAttribute("aria-valuenow")
  ).to.equal("42");

  let rawRetries = 0;
  el.addEventListener("lr-retry", () => rawRetries++);
  const retried = oneEvent(el, "lr-attachment-retry");
  failed.dispatchEvent(
    new CustomEvent("lr-retry", {
      bubbles: true,
      composed: true,
      detail: { attachmentId: "failed-doc" },
    })
  );
  const retryEvent = (await retried) as CustomEvent<{ attachmentId: string }>;
  expect(retryEvent.target === el).to.be.true;
  expect(retryEvent.detail.attachmentId).to.equal("failed-doc");
  expect(rawRetries).to.equal(0);
});

it("forwards LyraPromptInputAttachment.bytes to the attachment chip byte-count contract", async () => {
  const attachments: LyraPromptInputAttachment[] = [
    { attachmentId: "sized-doc", name: "sized.pdf", bytes: 2_048 },
  ];
  const el = (await fixture(html`
    <lr-prompt-input .attachments=${attachments}></lr-prompt-input>
  `)) as LyraPromptInput;
  const chip = el.shadowRoot!.querySelector(
    "lr-attachment-chip"
  ) as LyraAttachmentChip;
  await chip.updateComplete;

  expect(chip.bytes).to.equal(2_048);
  expect(
    chip.shadowRoot!.querySelector('[part="size"]')?.textContent?.trim()
  ).to.equal("2 kB");
});

it("preserves omitted attachment bytes instead of converting unknown size to a known empty file", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .attachments=${[{ attachmentId: "unknown-size", name: "unknown.pdf" }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const chip = el.shadowRoot!.querySelector(
    "lr-attachment-chip"
  ) as LyraAttachmentChip;

  expect(chip.bytes).to.equal(undefined);
  const size = chip.shadowRoot!.querySelector('[part="size"]') as HTMLElement;
  expect(size.hasAttribute("hidden")).to.be.true;
  expect(size.textContent?.trim()).to.equal("");
});

it("gates every composed interaction while disabled and forwards host click to the composer", async () => {
  const el = (await fixture(html`<lr-prompt-input
    disabled
    .attachments=${[{ attachmentId: "doc-1", name: "report.pdf" }]}
    .sources=${[{ id: "doc-1", label: "Report" }]}
    .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  const attachment = el.shadowRoot!.querySelector("lr-attachment-chip")!;
  const attachmentTrigger = el.shadowRoot!.querySelector(
    "lr-attachment-trigger"
  )!;
  const sources = el.shadowRoot!.querySelector("details")!;
  const popover = el.shadowRoot!.querySelector(
    "lr-mention-popover"
  ) as LyraMentionPopover;
  let additions = 0;
  let removals = 0;
  el.addEventListener("lr-attachments-add", () => additions++);
  el.addEventListener("lr-attachment-remove", () => removals++);

  expect(attachment.withoutRemoveButton).to.be.true;
  expect(sources.inert).to.be.true;
  expect(popover.open).to.be.false;

  attachmentTrigger.dispatchEvent(
    new CustomEvent("lr-files", {
      bubbles: true,
      composed: true,
      detail: { capability: "files", files: [] },
    })
  );
  attachment.dispatchEvent(
    new CustomEvent("lr-remove", {
      bubbles: true,
      composed: true,
      detail: { attachmentId: "doc-1" },
    })
  );
  expect(additions).to.equal(0);
  expect(removals).to.equal(0);

  el.click();
  expect(composer.shadowRoot!.activeElement == null).to.equal(true);
  el.disabled = false;
  await el.updateComplete;
  el.click();
  expect(composer.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "textarea"
  );
});

it("makes previewable attachments inert and suppresses their wrapper events while disabled", async () => {
  const el = (await fixture(html`<lr-prompt-input
    disabled
    .attachments=${[
      {
        attachmentId: "doc-1",
        name: "report.pdf",
        mimeType: "application/pdf",
        uri: "https://example.test/report.pdf",
      },
    ]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  const attachment = el.shadowRoot!.querySelector(
    "lr-attachment-chip"
  ) as HTMLElement & {
    inert: boolean;
  };
  let previewEvents = 0;
  el.addEventListener("lr-attachment-preview-request", () => previewEvents++);

  const request = new CustomEvent("lr-preview-request", {
    bubbles: true,
    composed: true,
    cancelable: true,
    detail: {
      attachmentId: "doc-1",
      name: "report.pdf",
      mimeType: "application/pdf",
      src: "https://example.test/report.pdf",
    },
  });
  attachment.dispatchEvent(request);

  expect(attachment.inert).to.be.true;
  expect(previewEvents).to.equal(0);
  expect(request.defaultPrevented).to.be.true;
});

it("applies per-instance strings to the prompt label", async () => {
  const el = (await fixture(
    html`<lr-prompt-input
      .strings=${{ promptInputLabel: "Invite IA" }}
    ></lr-prompt-input>`
  )) as LyraPromptInput;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')?.getAttribute("aria-label")
  ).to.equal("Invite IA");
});

it('uses the localized default label when label is omitted', async () => {
  const el = (await fixture(html`<lr-prompt-input></lr-prompt-input>`)) as LyraPromptInput;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label'),
  ).to.equal('AI prompt');
});

it('reads back an omitted label as undefined, not the empty string', async () => {
  const el = (await fixture(html`<lr-prompt-input></lr-prompt-input>`)) as LyraPromptInput;
  expect(el.label).to.equal(undefined);
});

it('suppresses the localized default label when label is explicitly empty', async () => {
  const el = (await fixture(
    html`<lr-prompt-input label=""></lr-prompt-input>`,
  )) as LyraPromptInput;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label'),
  ).to.equal('');
});

it("preserves an explicitly empty host aria-label and restores the prompt fallback when removed", async () => {
  const el = (await fixture(
    html`<lr-prompt-input
      aria-label="Prompt workspace"
      label="Visible prompt"
    ></lr-prompt-input>`
  )) as LyraPromptInput;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute("aria-label")).to.equal("Prompt workspace");

  el.accessibleLabel = "";
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("");

  el.accessibleLabel = null;
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Visible prompt");
});

it("is accessible with its composed controls populated", async () => {
  const el = await fixture(html`<lr-prompt-input
    .modelCatalog=${["fast"]}
    .sources=${[{ id: "doc-1", label: "Report" }]}
    .mentionItems=${[{ suggestionId: "ada", label: "Ada" }]}
  ></lr-prompt-input>`);
  expect(el.shadowRoot!.querySelectorAll("lr-chat-composer")).to.have.lengthOf(
    1
  );
  await expect(el).to.be.accessible();
});

async function settleNestedElements(root: Element): Promise<void> {
  for (let depth = 0; depth < 4; depth += 1) {
    const pending: Promise<unknown>[] = [];
    const visit = (node: Element): void => {
      const update = (node as Partial<{ updateComplete: Promise<unknown> }>).updateComplete;
      if (update) pending.push(update);
      for (const child of node.shadowRoot?.querySelectorAll('*') ?? []) visit(child);
    };
    visit(root);
    await Promise.all(pending);
  }
}

it('is accessible with a populated queue, voice catalog and attachments', async () => {
  const el = (await fixture(html`<lr-prompt-input
    .attachments=${[
      { attachmentId: 'doc-1', name: 'report.pdf', mimeType: 'application/pdf' },
      { attachmentId: 'img-1', name: 'diagram.png', mimeType: 'image/png' },
    ]}
    .voiceCatalog=${['calm', 'bright']}
    voice="calm"
    .queue=${[{ id: 'q1', value: 'Follow up' }, { id: 'q2', value: 'Then summarize' }]}
  ></lr-prompt-input>`)) as LyraPromptInput;
  await settleNestedElements(el);
  expect(el.shadowRoot!.querySelectorAll('lr-attachment-chip')).to.have.lengthOf(2);
  expect(el.shadowRoot!.querySelectorAll('lr-voice-picker')).to.have.lengthOf(1);
  const queue = el.shadowRoot!.querySelector('lr-prompt-queue');
  expect(queue?.shadowRoot?.querySelectorAll('[part~="item"]').length).to.equal(2);
  await expect(el).to.be.accessible();
});

// -- Focus/selection delegation to the embedded composer --------------------

it("delegates focus(), blur() and select() to the embedded composer", async () => {
  const el = (await fixture(
    html`<lr-prompt-input></lr-prompt-input>`
  )) as LyraPromptInput;
  await el.updateComplete;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;

  el.focus();
  expect(composer.shadowRoot!.activeElement === textarea).to.equal(true);

  el.value = "draft text";
  await el.updateComplete;
  await composer.updateComplete;
  el.select();
  expect(textarea.selectionStart).to.equal(0);
  expect(textarea.selectionEnd).to.equal(textarea.value.length);

  el.blur();
  expect(composer.shadowRoot!.activeElement !== textarea).to.equal(true);
});

it("forwards editing-assistance attributes to the nested native textarea", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      spellcheck="false"
      autocapitalize="off"
      autocorrect="off"
      wrap="hard"
      autocomplete="one-time-code"
      inputmode="numeric"
      enterkeyhint="send"
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const facade = el as LyraPromptInput & PromptInputEditingFacade;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;

  expect(facade.spellcheck).to.be.false;
  expect(facade.autocapitalize).to.equal("off");
  expect(facade.autocorrect).to.equal(false);
  expect(facade.wrap).to.equal("hard");
  expect(facade.autocomplete).to.equal("one-time-code");
  expect(facade.inputMode).to.equal("numeric");
  expect(facade.enterKeyHint).to.equal("send");
  expect(textarea.spellcheck).to.be.false;
  expect(textarea.getAttribute("autocapitalize")).to.equal("off");
  expect(textarea.getAttribute("autocorrect")).to.equal("off");
  expect(textarea.getAttribute("wrap")).to.equal("hard");
  expect(textarea.getAttribute("autocomplete")).to.equal("one-time-code");
  expect(textarea.getAttribute("inputmode")).to.equal("numeric");
  expect(textarea.getAttribute("enterkeyhint")).to.equal("send");
});

it("forwards readOnly/minLength/maxLength and keeps read-only edits inert", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      value="draft"
      readonly
      minlength="5"
      maxlength="8"
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.input!;
  let inputEvents = 0;
  el.addEventListener("lr-input", () => inputEvents++);

  expect(el.readOnly).to.be.true;
  expect(composer.readOnly).to.be.true;
  expect(textarea.readOnly).to.be.true;
  expect(composer.minLength).to.equal(5);
  expect(composer.maxLength).to.equal(8);
  expect(textarea.minLength).to.equal(5);
  expect(textarea.maxLength).to.equal(8);

  composer.dispatchEvent(
    new CustomEvent("lr-input", {
      bubbles: true,
      composed: true,
      detail: { value: "changed" },
    })
  );
  expect(el.value).to.equal("draft");
  expect(inputEvents).to.equal(0);

  el.readOnly = false;
  el.minLength = undefined;
  el.maxLength = undefined;
  await el.updateComplete;
  await composer.updateComplete;
  expect(textarea.readOnly).to.be.false;
  expect(textarea.hasAttribute("minlength")).to.be.false;
  expect(textarea.hasAttribute("maxlength")).to.be.false;

  el.minLength = Number.NEGATIVE_INFINITY;
  el.maxLength = 6.8;
  await el.updateComplete;
  await composer.updateComplete;
  expect(textarea.hasAttribute("minlength")).to.be.false;
  expect(textarea.maxLength).to.equal(6);
});

it('publishes exactly one native focus/blur pair for the primary editor, and never lr-focus/lr-blur', async () => {
  const wrapper = await fixture(html`<div>
    <button id="before" type="button">Before</button>
    <lr-prompt-input></lr-prompt-input>
    <button id="after" type="button">After</button>
  </div>`);
  const el = wrapper.querySelector("lr-prompt-input") as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const before = wrapper.querySelector("#before") as HTMLButtonElement;
  const after = wrapper.querySelector("#after") as HTMLButtonElement;
  const focuses: FocusEvent[] = [];
  const blurs: FocusEvent[] = [];
  let prefixedFocuses = 0;
  let prefixedBlurs = 0;
  el.addEventListener('focus', (event) => focuses.push(event as FocusEvent));
  el.addEventListener('blur', (event) => blurs.push(event as FocusEvent));
  el.addEventListener("lr-focus", () => prefixedFocuses++);
  el.addEventListener("lr-blur", () => prefixedBlurs++);

  before.focus();
  composer.focus();
  after.focus();

  expect(focuses).to.have.lengthOf(1);
  expect(blurs).to.have.lengthOf(1);
  expect(focuses[0]).to.be.instanceOf(FocusEvent);
  expect(blurs[0]).to.be.instanceOf(FocusEvent);
  expect(focuses[0]?.target === el).to.be.true;
  expect(blurs[0]?.target === el).to.be.true;
  // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
  expect(prefixedFocuses).to.equal(0);
  expect(prefixedBlurs).to.equal(0);
});

it('does not leak a descendant control\'s own native focus/blur as the composite\'s focus/blur', async () => {
  const el = (await fixture(
    html`<lr-prompt-input .modelCatalog=${['fast']}></lr-prompt-input>`
  )) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    'lr-chat-composer'
  ) as LyraChatComposer;
  await composer.updateComplete;
  const modelSelect = el.shadowRoot!.querySelector(
    'lr-model-select'
  ) as HTMLElement & { focus(): void; blur(): void };
  const attachmentTrigger = el.shadowRoot!.querySelector(
    'lr-attachment-trigger'
  ) as HTMLElement & { focus(): void; blur(): void };
  const focuses: FocusEvent[] = [];
  const blurs: FocusEvent[] = [];
  el.addEventListener('focus', (event) => focuses.push(event as FocusEvent));
  el.addEventListener('blur', (event) => blurs.push(event as FocusEvent));

  modelSelect.focus();
  modelSelect.blur();
  attachmentTrigger.focus();
  attachmentTrigger.blur();

  expect(focuses).to.have.lengthOf(0);
  expect(blurs).to.have.lengthOf(0);

  // The primary composer's own focus/blur still relays exactly once -- only descendants leak.
  composer.focus();
  composer.blur();

  expect(focuses).to.have.lengthOf(1);
  expect(blurs).to.have.lengthOf(1);
  expect(focuses[0]?.target === el).to.be.true;
  expect(blurs[0]?.target === el).to.be.true;
});

it("keeps the footer slot stable while tracking live and reconnected slot content", async () => {
  const container = await fixture(
    html`<div><lr-prompt-input></lr-prompt-input></div>`
  );
  const el = container.querySelector("lr-prompt-input") as LyraPromptInput;
  expect(el.shadowRoot!.querySelector('[part="chips"]') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="footer"]') === null).to.be.true;

  const footerSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="footer"]')!;
  expect(footerSlot.parentElement?.hidden).to.equal(true);
  const chip = document.createElement("span");
  chip.slot = "chips";
  chip.textContent = "report.pdf";
  const footer = document.createElement("span");
  footer.slot = "footer";
  footer.textContent = "Footer";
  el.append(chip, footer);
  await waitUntil(
    () =>
      el.shadowRoot!.querySelector('[part="chips"]') !== null &&
      el.shadowRoot!.querySelector('[part="footer"]') !== null
  );

  expect(el.shadowRoot!.querySelector('slot[name="footer"]') === footerSlot).to.equal(true);
  expect(footerSlot.assignedElements().map(element => element.textContent)).to.deep.equal(["Footer"]);
  chip.remove();
  footer.remove();
  await waitUntil(
    () =>
      el.shadowRoot!.querySelector('[part="chips"]') === null &&
      el.shadowRoot!.querySelector('[part="footer"]') === null
  );

  expect(el.shadowRoot!.querySelector('slot[name="footer"]') === footerSlot).to.equal(true);
  expect(footerSlot.parentElement?.hidden).to.equal(true);
  el.remove();
  const reconnectedChip = document.createElement("span");
  reconnectedChip.slot = "chips";
  reconnectedChip.textContent = "reconnected.txt";
  el.append(reconnectedChip);
  container.append(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="chips"]')).to.not.equal(null);
  expect(el.shadowRoot!.querySelector('[part="footer"]') === null).to.be.true;
});

it("leaves native editing-assistance defaults unchanged when the new prompt properties are unset", async () => {
  const el = (await fixture(
    html`<lr-prompt-input></lr-prompt-input>`
  )) as LyraPromptInput;
  const facade = el as LyraPromptInput & PromptInputEditingFacade;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;

  expect(facade.spellcheck).to.be.true;
  expect(facade.autocapitalize).to.equal("");
  expect(facade.autocorrect).to.equal(true);
  expect(facade.wrap).to.equal("soft");
  expect(facade.autocomplete).to.equal("");
  expect(facade.inputMode).to.equal("");
  expect(facade.enterKeyHint).to.equal("");
  expect(textarea.spellcheck).to.be.true;
  expect(textarea.getAttribute("wrap")).to.equal("soft");
  expect(textarea.hasAttribute("autocapitalize")).to.be.false;
  expect(textarea.hasAttribute("autocorrect")).to.be.false;
  expect(textarea.hasAttribute("autocomplete")).to.be.false;
  expect(textarea.hasAttribute("inputmode")).to.be.false;
  expect(textarea.hasAttribute("enterkeyhint")).to.be.false;
});

it("forwards selection and silent range editing while synchronizing the outer prompt value", async () => {
  const el = (await fixture(
    html`<lr-prompt-input value="hello world"></lr-prompt-input>`
  )) as LyraPromptInput;
  const facade = el as LyraPromptInput & PromptInputEditingFacade;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  let inputEvents = 0;
  el.addEventListener("lr-input", () => inputEvents++);

  expect(facade.input === textarea).to.be.true;
  facade.select();
  expect(facade.selectionStart).to.equal(0);
  expect(facade.selectionEnd).to.equal("hello world".length);

  facade.setSelectionRange(6, 11, "forward");
  expect(facade.selectionStart).to.equal(6);
  expect(facade.selectionEnd).to.equal(11);
  expect(facade.selectionDirection).to.equal("forward");

  facade.selectionStart = 0;
  facade.selectionEnd = textarea.value.length;
  facade.selectionDirection = "backward";
  expect(textarea.selectionStart).to.equal(0);
  expect(textarea.selectionEnd).to.equal("hello world".length);
  expect(textarea.selectionDirection).to.equal("backward");

  facade.setRangeText("Lyra", 6, 11, "select");
  expect(el.value).to.equal("hello Lyra");
  expect(composer.value).to.equal("hello Lyra");
  expect(textarea.value).to.equal("hello Lyra");

  facade.setSelectionRange(6, 10);
  facade.setRangeText("world");
  expect(el.value).to.equal("hello world");
  expect(composer.value).to.equal("hello world");
  expect(inputEvents).to.equal(0);
});

it("keeps the text editing facade inert before the composed textarea renders", () => {
  const detached = document.createElement(
    "lr-prompt-input"
  ) as LyraPromptInput & PromptInputEditingFacade;

  expect(detached.input === null).to.be.true;
  expect(detached.selectionStart).to.equal(null);
  expect(detached.selectionEnd).to.equal(null);
  expect(detached.selectionDirection).to.equal(null);
  expect(() => {
    detached.selectionStart = 0;
    detached.selectionEnd = 0;
    detached.selectionDirection = "forward";
    detached.select();
    detached.setSelectionRange(0, 0);
    detached.setRangeText("ignored");
  }).to.not.throw();
  expect(detached.value).to.equal("");
});

it("forwards status, placeholder and withoutEnterSubmit to the composed chat composer", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      status="sending"
      placeholder="Ask anything"
      without-enter-submit
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;

  // `status` is not cosmetic: the composer gates Enter-to-submit and its send/stop button on it.
  expect(composer.status).to.equal("sending");
  expect(composer.placeholder).to.equal("Ask anything");
  expect(composer.withoutEnterSubmit).to.equal(true);
});

it('normalizes hostile status without rewriting the prompt host’s authored attribute', async () => {
  const el = (await fixture(
    html`<lr-prompt-input status="busy"></lr-prompt-input>`
  )) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    'lr-chat-composer'
  ) as LyraChatComposer;
  await composer.updateComplete;

  expect(el.status).to.equal('idle');
  expect(el.getAttribute('status')).to.equal('busy');
  expect(composer.status).to.equal('idle');
  expect(composer.getAttribute('status')).to.equal('idle');

  (el as unknown as { status: unknown }).status = 'busy';
  await el.updateComplete;
  await composer.updateComplete;

  expect(el.status).to.equal('idle');
  expect(el.getAttribute('status')).to.equal('busy');
  expect(composer.status).to.equal('idle');
});

it("forwards the unset defaults of status, placeholder and withoutEnterSubmit unchanged", async () => {
  const el = (await fixture(
    html`<lr-prompt-input></lr-prompt-input>`
  )) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;

  expect(el.status).to.equal("idle");
  expect(el.placeholder).to.equal("");
  expect(el.withoutEnterSubmit).to.equal(false);
  expect(composer.status).to.equal("idle");
  expect(composer.placeholder).to.equal("");
  expect(composer.withoutEnterSubmit).to.equal(false);
});

it("suppresses Enter-to-submit end to end while without-enter-submit is set, and restores it when cleared", async () => {
  const el = (await fixture(html`
    <lr-prompt-input without-enter-submit value="drafted"></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;

  let submits = 0;
  el.addEventListener("lr-submit", () => {
    submits += 1;
  });
  textarea.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
    })
  );
  expect(
    submits,
    "Enter must not submit while without-enter-submit is set"
  ).to.equal(0);

  el.withoutEnterSubmit = false;
  await el.updateComplete;
  await composer.updateComplete;
  textarea.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
    })
  );
  expect(
    submits,
    "Enter submits again once without-enter-submit is cleared"
  ).to.equal(1);
});

it("gates Enter-to-submit on the forwarded status, so a sending prompt cannot submit again", async () => {
  const el = (await fixture(
    html`<lr-prompt-input status="sending" value="drafted"></lr-prompt-input>`
  )) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector(
    "lr-chat-composer"
  ) as LyraChatComposer;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;

  let submits = 0;
  el.addEventListener("lr-submit", () => {
    submits += 1;
  });
  textarea.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
    })
  );
  expect(submits, "a sending composer never submits on Enter").to.equal(0);

  el.status = "idle";
  await el.updateComplete;
  await composer.updateComplete;
  textarea.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
    })
  );
  expect(submits, "an idle composer submits on Enter").to.equal(1);
});

it("normalizes attachment identity before rendering and keys surviving chips by attachmentId", async () => {
  const first = { attachmentId: "first", name: "First.pdf" };
  const second = { attachmentId: "second", name: "Second.pdf" };
  const el = (await fixture(html`<lr-prompt-input
    .attachments=${[
      { attachmentId: "", name: "Empty.pdf" },
      first,
      { attachmentId: "first", name: "Ignored.pdf" },
      { attachmentId: "   ", name: "Whitespace.pdf" },
      second,
    ]}
  ></lr-prompt-input>`)) as LyraPromptInput;

  let chips = [...el.shadowRoot!.querySelectorAll<LyraAttachmentChip>("lr-attachment-chip")];
  expect(chips.map((chip) => chip.attachmentId)).to.deep.equal(["first", "second"]);
  expect(chips.map((chip) => chip.name)).to.deep.equal(["First.pdf", "Second.pdf"]);
  const retainedSecond = chips[1]!;

  el.attachments = [second, first];
  await el.updateComplete;
  chips = [...el.shadowRoot!.querySelectorAll<LyraAttachmentChip>("lr-attachment-chip")];
  expect(chips.map((chip) => chip.attachmentId)).to.deep.equal(["second", "first"]);
  expect(chips[0] === retainedSecond, "the same attachment keeps its rendered chip").to.equal(true);
});

it('normalizes source, selected-source, and queue identities before rendering or section gating', async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input
    .sources=${[
      null,
      { id: '   ', label: 'Blank' },
      { id: 'source-a', label: 'First source' },
      { id: 'source-a', label: 'Ignored duplicate' },
    ] as unknown as LyraPromptInput['sources']}
    .selectedSourceIds=${['', 'source-a', 'source-a']}
    .queue=${[
      undefined,
      { id: '', value: 'Blank' },
      { id: 'queue-a', value: 'First queued prompt' },
      { id: 'queue-a', value: 'Ignored duplicate' },
    ] as unknown as LyraPromptInput['queue']}
  ></lr-prompt-input>`);

  const picker = el.shadowRoot!.querySelector('lr-source-picker') as HTMLElement & {
    sources: readonly { id: string; label: string }[];
    selectedSourceIds: readonly string[];
  };
  const queue = el.shadowRoot!.querySelector('lr-prompt-queue') as HTMLElement & {
    items: readonly { id: string; value: string }[];
  };
  expect(picker.sources.map((source) => source.label)).to.deep.equal(['First source']);
  expect(picker.selectedSourceIds).to.deep.equal(['source-a']);
  expect(queue.items.map((item) => item.value)).to.deep.equal(['First queued prompt']);

  el.sources = [null, { id: ' ', label: 'Blank' }] as unknown as typeof el.sources;
  el.queue = [false, { id: '', value: 'Blank' }] as unknown as typeof el.queue;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-source-picker') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-prompt-queue') === null).to.be.true;
});

describe('voice preview requests', () => {
  it("lets the built-in voice picker's cancelable preview request reach the host so it can supply its own TTS", async () => {
    const el = await fixture<LyraPromptInput>(html`<lr-prompt-input
      .voiceCatalog=${['calm', 'bright']}
      voice="calm"
    ></lr-prompt-input>`);
    const picker = el.shadowRoot!.querySelector('lr-voice-picker') as HTMLElement & {
      readonly updateComplete: Promise<boolean>;
    };
    await picker.updateComplete;
    const previewButton = picker.shadowRoot!.querySelector<HTMLElement>('[part~="preview-button"]')!;
    const received: string[] = [];
    const requests: CustomEvent<{ voiceId: string; previewUrl?: string }>[] = [];
    const onHost = (event: Event): void => {
      received.push('host');
      requests.push(event as CustomEvent<{ voiceId: string; previewUrl?: string }>);
      // A host that plays its own TTS takes over the preview.
      event.preventDefault();
    };
    const onDocument = (): void => {
      received.push('document');
    };
    el.addEventListener('lr-preview-request', onHost);
    document.addEventListener('lr-preview-request', onDocument);
    try {
      previewButton.focus();
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => received.length === 2, 'keyboard activation did not request a preview');
    } finally {
      el.removeEventListener('lr-preview-request', onHost);
      document.removeEventListener('lr-preview-request', onDocument);
    }

    expect(received).to.deep.equal(['host', 'document']);
    expect(requests.map((event) => event.detail.voiceId)).to.deep.equal(['calm']);
    expect(requests.map((event) => event.cancelable)).to.deep.equal([true]);
    expect(requests.map((event) => event.defaultPrevented)).to.deep.equal([true]);
  });
});

function describedByIds(textarea: HTMLTextAreaElement & { ariaDescribedByElements?: readonly Element[] | null }): string[] {
  return Reflect.has(textarea, "ariaDescribedByElements")
    ? Array.from(textarea.ariaDescribedByElements ?? []).map((node) => node.id)
    : textarea.getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
}

it("forwards a host aria-describedby and the composer's row, submit and stop knobs", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="prompt-hint">Shift+Enter for a new line</p>
    <lr-prompt-input
      aria-describedby="prompt-hint"
      submit-disabled
      without-stop
      min-rows="2"
      max-rows="4"
    ></lr-prompt-input>
  </div>`);
  const el = wrapper.querySelector("lr-prompt-input") as LyraPromptInput;
  await el.updateComplete;
  const composer = el.shadowRoot!.querySelector("lr-chat-composer") as LyraChatComposer;
  await composer.updateComplete;
  expect([composer.submitDisabled, composer.withoutStop, composer.minRows, composer.maxRows]).to.deep.equal([true, true, 2, 4]);
  await waitUntil(() => describedByIds(composer.input!).includes("prompt-hint"), "the host description reaches the textarea");
});

it("forwards frame, actions-layout and the toolbar slot to the composed composer", async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input frame="plain" actions-layout="stacked"
    ><span slot="toolbar" id="tb">tools</span></lr-prompt-input
  >`);
  await el.updateComplete;
  const composer = el.shadowRoot!.querySelector("lr-chat-composer") as LyraChatComposer;
  await composer.updateComplete;
  expect([composer.frame, composer.actionsLayout]).to.deep.equal(["plain", "stacked"]);
  await waitUntil(() => {
    const slot = composer.shadowRoot!.querySelector('slot[name="toolbar"]') as HTMLSlotElement;
    return slot.assignedElements({ flatten: true }).some((node) => node.id === "tb");
  }, "the toolbar content reaches the composer toolbar slot");
});

it('preserves idle updateComplete Promise identity across repeated reads', async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input></lr-prompt-input>`);
  await el.updateComplete;
  expect(el.updateComplete === el.updateComplete).to.equal(true);
});

it('discovers dynamically appended and slot-reassigned toolbar and end passthrough children', async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input></lr-prompt-input>`);
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as LyraChatComposer;
  await composer.updateComplete;
  expect(composer.shadowRoot!.querySelector('[part="action-button"]') === null).to.equal(false);
  expect(composer.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!.hidden).to.equal(true);

  const toolbarBtn = document.createElement('button');
  toolbarBtn.id = 'dyn-toolbar';
  toolbarBtn.type = 'button';
  toolbarBtn.slot = 'toolbar';
  toolbarBtn.textContent = 'Format';
  const endBtn = document.createElement('button');
  endBtn.id = 'dyn-end';
  endBtn.type = 'button';
  endBtn.slot = 'end';
  endBtn.textContent = 'Custom send';
  el.append(toolbarBtn, endBtn);

  const toolbarSlot = composer.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="toolbar"]')!;
  const endSlot = composer.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="end"]')!;
  await waitUntil(
    () =>
      toolbarSlot.assignedElements({ flatten: true }).some((node) => node.id === 'dyn-toolbar') &&
      endSlot.assignedElements({ flatten: true }).some((node) => node.id === 'dyn-end') &&
      composer.shadowRoot!.querySelector('[part="action-button"]') === null,
    'dynamically appended toolbar and end children reach the composer and replace the built-in action',
  );
  expect(composer.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!.hidden).to.equal(false);

  toolbarBtn.remove();
  endBtn.remove();
  await waitUntil(
    () =>
      composer.shadowRoot!.querySelector('[part="action-button"]') !== null &&
      composer.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!.hidden,
    'removing dynamic passthrough children restores the built-in action and hides the toolbar',
  );

  // Flipping an existing unslotted child's slot attribute also mounts the passthrough slots.
  const flippedToolbar = document.createElement('button');
  flippedToolbar.id = 'flip-toolbar';
  flippedToolbar.type = 'button';
  flippedToolbar.textContent = 'Flipped tool';
  const flippedEnd = document.createElement('button');
  flippedEnd.id = 'flip-end';
  flippedEnd.type = 'button';
  flippedEnd.textContent = 'Flipped send';
  el.append(flippedToolbar, flippedEnd);
  await el.updateComplete;
  flippedToolbar.setAttribute('slot', 'toolbar');
  flippedEnd.setAttribute('slot', 'end');

  await waitUntil(
    () =>
      toolbarSlot.assignedElements({ flatten: true }).some((node) => node.id === 'flip-toolbar') &&
      endSlot.assignedElements({ flatten: true }).some((node) => node.id === 'flip-end') &&
      composer.shadowRoot!.querySelector('[part="action-button"]') === null,
    'reassigned slot attributes reach the composer and replace the built-in action',
  );
});

it('restores composed composer value and source-picker selection on synchronous rollback', async () => {
  const el = await fixture<LyraPromptInput>(html`
    <lr-prompt-input
      value="locked"
      .sources=${[
        { id: 's1', label: 'One' },
        { id: 's2', label: 'Two' },
      ]}
      .selectedSourceIds=${['s1']}
    ></lr-prompt-input>
  `);
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as LyraChatComposer;
  const picker = el.shadowRoot!.querySelector('lr-source-picker') as LyraSourcePicker;
  await composer.updateComplete;
  await picker.updateComplete;

  el.addEventListener('lr-input', () => {
    el.value = 'locked';
  });
  const textarea = el.input!;
  textarea.value = 'locked!';
  textarea.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  await composer.updateComplete;
  expect(el.value).to.equal('locked');
  expect(composer.value).to.equal('locked');
  expect(textarea.value).to.equal('locked');

  const retainedSelection = el.selectedSourceIds;
  el.addEventListener('lr-sources-change', () => {
    el.selectedSourceIds = retainedSelection;
  });
  const rows = [...picker.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')];
  rows[1]!.click();
  await el.updateComplete;
  await picker.updateComplete;
  expect([...el.selectedSourceIds]).to.deep.equal(['s1']);
  expect([...picker.selectedSourceIds]).to.deep.equal(['s1']);
  expect(rows[0]!.getAttribute('aria-checked')).to.equal('true');
  expect(rows[1]!.getAttribute('aria-checked')).to.equal('false');

  // Reconciles a diverged child selection even when the host property keeps its cached reference.
  picker.selectedSourceIds = ['s2'];
  await picker.updateComplete;
  el.requestUpdate();
  await el.updateComplete;
  await picker.updateComplete;
  expect([...picker.selectedSourceIds]).to.deep.equal(['s1']);
  expect(rows[1]!.getAttribute('aria-checked')).to.equal('false');
});

it('contains nested source-picker lr-selection-change-request while emitting lr-sources-change', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-prompt-input
        .sources=${[
          { id: 's1', label: 'One' },
          { id: 's2', label: 'Two' },
        ]}
      ></lr-prompt-input>
    </div>
  `);
  const el = wrapper.querySelector('lr-prompt-input') as LyraPromptInput;
  await el.updateComplete;
  const picker = el.shadowRoot!.querySelector('lr-source-picker') as LyraSourcePicker;
  await picker.updateComplete;

  const leakedRequests: string[] = [];
  const emittedSelections: string[][] = [];
  el.addEventListener('lr-selection-change-request', () => leakedRequests.push('host'));
  wrapper.addEventListener('lr-selection-change-request', () => leakedRequests.push('wrapper'));
  el.addEventListener('lr-sources-change', (event) => {
    emittedSelections.push([...event.detail.selectedSourceIds]);
  });

  picker.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.click();
  await el.updateComplete;
  picker.shadowRoot!.querySelector<HTMLElement>('[part="select-all-control"]')!.click();
  await el.updateComplete;

  expect(leakedRequests).to.deep.equal([]);
  expect(emittedSelections).to.deep.equal([['s1'], ['s1', 's2']]);
});

it('preserves opaque metadata identity and validates queue rows before deduplication on public queue assignment', async () => {
  class CustomQueueMetadata {
    constructor(readonly token: string) {}
  }
  const plainMetadata = { origin: 'plain' };
  const classMetadata = new CustomQueueMetadata('instance');
  let reflections = 0;
  const hostileMetadata = new Proxy(
    { origin: 'hostile' },
    {
      ownKeys(): never[] {
        reflections += 1;
        throw new Error('must not inspect opaque queue metadata');
      },
    },
  );

  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input></lr-prompt-input>`);
  el.queue = [
    { id: 'dup', value: 123 as unknown as string },
    { id: 'dup', value: 'Valid duplicate', metadata: plainMetadata },
    { id: 'cls', value: 'Class metadata', metadata: classMetadata as unknown as Record<string, unknown> },
    { id: 'hostile', value: 'Hostile metadata', metadata: hostileMetadata },
  ];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  const queue = el.shadowRoot!.querySelector('lr-prompt-queue') as LyraPromptQueue;
  await queue.updateComplete;
  const rows = [...queue.shadowRoot!.querySelectorAll<HTMLElement>('[part~="item"]')];
  expect(rows.map((row) => row.dataset['id'])).to.deep.equal(['dup', 'cls', 'hostile']);
  expect(
    (rows[0]!.querySelector('[part="editor"]') as HTMLElement & { value: string }).value,
  ).to.equal('Valid duplicate');

  const sent = oneEvent(el, 'lr-send-now');
  queue.shadowRoot!.querySelector<HTMLElement>('[data-id="hostile"] [data-action="send"]')!.click();
  const sentDetail = ((await sent) as CustomEvent<{ item: PromptQueueItem }>).detail;
  expect(sentDetail.item.metadata === hostileMetadata).to.equal(true);

  const changed = oneEvent(el, 'lr-queue-change');
  queue.shadowRoot!.querySelector('[data-id="dup"] [part="editor"]')!.dispatchEvent(
    new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'Edited duplicate' } }),
  );
  const changedDetail = ((await changed) as CustomEvent<PromptQueueChangeDetail>).detail;
  expect(changedDetail.items[0]?.metadata === plainMetadata).to.equal(true);
  expect(changedDetail.items[1]?.metadata === (classMetadata as unknown)).to.equal(true);
  expect(changedDetail.items[2]?.metadata === hostileMetadata).to.equal(true);
  expect(reflections).to.equal(0);

  el.queue = [{ id: 'only-invalid', value: 42 as unknown as string }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-prompt-queue') === null).to.equal(true);
});

it('preserves default min-rows and max-rows for empty attributes and parses spellcheck case-insensitively', async () => {
  const el = await fixture<LyraPromptInput>(html`
    <lr-prompt-input max-rows="" min-rows="" spellcheck="FALSE"></lr-prompt-input>
  `);
  const composer = el.shadowRoot!.querySelector('lr-chat-composer') as LyraChatComposer;
  await composer.updateComplete;

  expect(el.minRows).to.equal(1);
  expect(el.maxRows).to.equal(8);
  expect(composer.minRows).to.equal(1);
  expect(composer.maxRows).to.equal(8);
  expect(el.spellcheck).to.equal(false);
  expect(el.input!.spellcheck).to.equal(false);

  el.setAttribute('max-rows', '4');
  await el.updateComplete;
  expect(el.maxRows).to.equal(4);
  el.setAttribute('max-rows', '');
  await el.updateComplete;
  expect(el.maxRows).to.equal(8);
  expect(composer.maxRows).to.equal(8);
});

it('moves focus to the queue base instead of body when switching readonly while a queue editor holds focus', async () => {
  const el = await fixture<LyraPromptInput>(html`
    <lr-prompt-input .queue=${[{ id: 'q1', value: 'Follow up' }]}></lr-prompt-input>
  `);
  const queue = el.shadowRoot!.querySelector('lr-prompt-queue') as LyraPromptQueue;
  await queue.updateComplete;
  const editor = queue.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="editor"]')!;
  await editor.updateComplete;
  const textarea = editor.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!;
  await focusByKeyboard(textarea);
  expect(deepActiveElementIn(document) === textarea).to.equal(true);

  el.readOnly = true;
  await el.updateComplete;
  await queue.updateComplete;

  const queueBase = queue.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(deepActiveElementIn(document) === queueBase).to.equal(true);
  expect(document.activeElement === document.body).to.equal(false);
});

it('keeps the composed source picker inspectable and accessible while readonly', async () => {
  const el = await fixture<LyraPromptInput>(html`
    <lr-prompt-input
      readonly
      .sources=${[
        {
          id: 'folder',
          label: 'Reports',
          children: [
            { id: 'doc1', label: 'Q3.pdf', mimeType: 'application/pdf' },
            { id: 'doc2', label: 'Notes.txt', mimeType: 'text/plain' },
          ],
        },
      ]}
      .selectedSourceIds=${['doc1']}
    ></lr-prompt-input>
  `);
  const details = el.shadowRoot!.querySelector<HTMLDetailsElement>('[part="sources"]')!;
  expect(details.querySelector('[part="sources-summary"]')?.textContent?.trim()).to.equal('Sources');
  details.open = true;
  const picker = el.shadowRoot!.querySelector('lr-source-picker') as LyraSourcePicker;
  await picker.updateComplete;

  expect(picker.readonly).to.equal(true);
  expect(picker.inert).to.equal(false);

  let changes = 0;
  el.addEventListener('lr-sources-change', () => {
    changes += 1;
  });

  picker.shadowRoot!.querySelector<HTMLElement>('[part="disclosure"]')!.click();
  await picker.updateComplete;
  const items = [...picker.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')];
  expect(items).to.have.lengthOf(3);
  items[2]!.click();
  await el.updateComplete;
  await picker.updateComplete;

  expect(changes).to.equal(0);
  expect([...el.selectedSourceIds]).to.deep.equal(['doc1']);
  await expect(el).to.be.accessible();
});

it('keeps focus inside the prompt when readOnly hides the focused queue action', async () => {
  const el = await fixture<LyraPromptInput>(html`
    <lr-prompt-input .queue=${[{ id: 'one', value: 'First' }, { id: 'two', value: 'Second' }]}></lr-prompt-input>
  `);
  const queue = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-prompt-queue')!;
  await queue.updateComplete;
  const send = queue.shadowRoot!.querySelector<HTMLElement>('[data-action="send"]')!;
  await focusByKeyboard(send);
  expect(queue.shadowRoot!.activeElement === send).to.equal(true);

  el.readOnly = true;
  await el.updateComplete;
  await queue.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(getComputedStyle(queue.shadowRoot!.querySelector('[part="actions"]')!).display).to.equal('none');
  expect(queue.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

for (const part of ['retry-button', 'remove-button'] as const) {
  it(`moves focus to the editor when readOnly takes away the focused attachment ${part}`, async () => {
    const el = await fixture<LyraPromptInput>(html`
      <lr-prompt-input .attachments=${[{ attachmentId: 'a', name: 'notes.txt', status: 'error' }]}></lr-prompt-input>
    `);
    const chip = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-attachment-chip')!;
    await chip.updateComplete;
    const button = chip.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    await focusByKeyboard(button);
    expect(chip.shadowRoot!.activeElement === button).to.equal(true);

    el.readOnly = true;
    await el.updateComplete;
    await chip.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(el.input!.matches(':focus')).to.equal(true);
  });
}

it('leaves focus alone when it is outside the prompt while readOnly changes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><button type="button">Outside</button>
      <lr-prompt-input .attachments=${[{ attachmentId: 'a', name: 'notes.txt', status: 'error' }]}></lr-prompt-input></div>
  `);
  const outside = wrapper.querySelector('button')!;
  const el = wrapper.querySelector<LyraPromptInput>('lr-prompt-input')!;
  await focusByKeyboard(outside);
  el.readOnly = true;
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(document.activeElement === outside).to.equal(true);
});
