import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraAttachmentChip } from '../../media/attachment-chip/attachment-chip.class.js';
import type { LyraChatComposer } from '../chat-composer/chat-composer.class.js';
import type { LyraMentionPopover } from '../../utility/mention-popover/mention-popover.class.js';
import '../../lr-prompt-input.js';
import type { LyraPromptInput, LyraPromptInputAttachment } from './prompt-input.class.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { type PromptInputEditingFacade } from '../../../../test/prompt-input-fixtures.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-prompt-input', 'name');

it("replaces the trigger as well when a suggestion asks for it", async () => {
  const el = (await fixture(html`
    <lr-prompt-input
      .mentionItems=${[{ suggestionId: "input", label: "Input", insertText: "{{input}}", replaceTrigger: true }]}
    ></lr-prompt-input>
  `)) as LyraPromptInput;
  const composer = el.shadowRoot!.querySelector("lr-chat-composer") as LyraChatComposer;
  const popover = el.shadowRoot!.querySelector("lr-mention-popover") as LyraMentionPopover;
  composer.value = "@";
  await composer.updateComplete;
  composer.setSelectionRange(1, 1);
  composer.dispatchEvent(new CustomEvent("lr-input", { bubbles: true, composed: true, detail: { value: "@" } }));
  await el.updateComplete;
  await popover.updateComplete;
  popover.shadowRoot!.querySelector<HTMLElement>('[role="option"]')!.click();
  await el.updateComplete;
  expect(el.value).to.equal("{{input}} ");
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

it("inserts nothing when the suggestions are replaced while one is picked", async () => {
  const el = await fixture<LyraPromptInput>(html`
    <lr-prompt-input .mentionItems=${[{ suggestionId: "ada", label: "Ada", insertText: "ada" }]}></lr-prompt-input>
  `);
  const composer = el.shadowRoot!.querySelector("lr-chat-composer") as LyraChatComposer;
  composer.value = "@a";
  await composer.updateComplete;
  composer.setSelectionRange(2, 2);
  composer.dispatchEvent(new CustomEvent("lr-input", { bubbles: true, composed: true, detail: { value: "@a" } }));
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector("lr-mention-popover") as LyraMentionPopover;
  await popover.updateComplete;
  const events: string[] = [];
  for (const type of ["lr-input", "lr-mention-select"]) el.addEventListener(type, () => events.push(type));
  el.addEventListener("click", () => {
    el.mentionItems = [{ suggestionId: "ada", label: "Someone else", insertText: "other", disabled: true }];
  }, { capture: true, once: true });
  popover.shadowRoot!.querySelector<HTMLElement>('[role="option"]')!.click();
  expect([el.value, events]).to.deep.equal(["@a", []]);
  await el.updateComplete;
  await popover.updateComplete;
  expect(popover.open).to.equal(false);
});

for (const refused of [false, true]) {
  it(`tells a capture listener of ${refused ? "no pick that it refuses" : "one pick, with its trigger"}`, async () => {
    const el = await fixture<LyraPromptInput>(html`
      <lr-prompt-input .mentionItems=${[{ suggestionId: "ada", label: "Ada", insertText: "ada" }]}></lr-prompt-input>
    `);
    const composer = el.shadowRoot!.querySelector("lr-chat-composer") as LyraChatComposer;
    composer.value = "@a";
    await composer.updateComplete;
    composer.setSelectionRange(2, 2);
    composer.dispatchEvent(new CustomEvent("lr-input", { bubbles: true, composed: true, detail: { value: "@a" } }));
    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector("lr-mention-popover") as LyraMentionPopover;
    await popover.updateComplete;
    const heard: unknown[] = [];
    for (const type of ["lr-mention-select", "lr-mention-close"])
      el.addEventListener(type, (event: Event) => heard.push([type, (event as CustomEvent).detail?.trigger]), true);
    if (refused) el.addEventListener("click", () => { el.mentionItems = []; }, { capture: true, once: true });
    popover.shadowRoot!.querySelector<HTMLElement>('[role="option"]')!.click();
    await el.updateComplete;
    await popover.updateComplete;
    expect(heard).to.deep.equal(refused ? [] : [["lr-mention-select", "@"]]);
    expect(el.value).to.equal(refused ? "@a" : "@ada ");
  });
}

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

it("forwards readonly/minlength/maxlength and keeps read-only edits inert", async () => {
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

  expect(el.readonly).to.be.true;
  expect(composer.readonly).to.be.true;
  expect(textarea.readOnly).to.be.true;
  expect(composer.minlength).to.equal(5);
  expect(composer.maxlength).to.equal(8);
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

  el.readonly = false;
  el.minlength = undefined;
  el.maxlength = undefined;
  await el.updateComplete;
  await composer.updateComplete;
  expect(textarea.readOnly).to.be.false;
  expect(textarea.hasAttribute("minlength")).to.be.false;
  expect(textarea.hasAttribute("maxlength")).to.be.false;

  el.minlength = Number.NEGATIVE_INFINITY;
  el.maxlength = 6.8;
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
