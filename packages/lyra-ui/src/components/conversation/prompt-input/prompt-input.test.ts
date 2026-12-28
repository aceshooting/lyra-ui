import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraAttachmentTrigger } from '../../media/attachment-trigger/attachment-trigger.class.js';
import type { LyraChatComposer } from '../chat-composer/chat-composer.class.js';
import type { LyraMentionPopover } from '../../utility/mention-popover/mention-popover.class.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import type { PromptQueueChangeDetail, PromptQueueItem } from '../prompt-queue/prompt-queue.class.js';
import '../../lr-prompt-input.js';
import type { LyraPromptInput } from './prompt-input.class.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-prompt-input', 'name');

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

  let caretInListener: number | null = null;
  el.addEventListener("lr-input", (event) => {
    caretInListener = el.selectionStart;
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
  expect(caretInListener, "a listener already finds the caret behind the insertion").to.equal(11);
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
