import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraAttachmentChip } from '../../media/attachment-chip/attachment-chip.class.js';
import type { LyraChatComposer } from '../chat-composer/chat-composer.class.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import type { LyraPromptQueue, PromptQueueChangeDetail, PromptQueueItem } from '../prompt-queue/prompt-queue.class.js';
import type { LyraSourcePicker } from '../../retrieval/source-picker/source-picker.class.js';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-prompt-input.js';
import type { LyraPromptInput } from './prompt-input.class.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { type PromptInputEditingFacade } from '../../../../test/prompt-input-fixtures.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-prompt-input', 'name');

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
  expect([el.getAttribute("frame"), el.getAttribute("actions-layout")]).to.deep.equal(["plain", "stacked"]);
  el.frame = "bogus" as LyraPromptInput["frame"];
  el.actionsLayout = "bogus" as LyraPromptInput["actionsLayout"];
  el.toolbarPlacement = "bogus" as LyraPromptInput["toolbarPlacement"];
  el.toolbarAlign = "bogus" as LyraPromptInput["toolbarAlign"];
  await el.updateComplete;
  await composer.updateComplete;
  expect([el.frame, el.actionsLayout, el.toolbarPlacement, el.toolbarAlign]).to.deep.equal([
    "card",
    "inline",
    "above",
    "start",
  ]);
  expect([
    el.getAttribute("frame"),
    el.getAttribute("actions-layout"),
    el.getAttribute("toolbar-placement"),
    el.getAttribute("toolbar-align"),
  ]).to.deep.equal(["card", "inline", "above", "start"]);
  el.setAttribute("frame", "bogus");
  el.setAttribute("actions-layout", "bogus");
  el.setAttribute("toolbar-placement", "bogus");
  el.setAttribute("toolbar-align", "bogus");
  await el.updateComplete;
  expect([el.frame, el.actionsLayout, el.toolbarPlacement, el.toolbarAlign]).to.deep.equal([
    "card",
    "inline",
    "above",
    "start",
  ]);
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

  el.readonly = true;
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

it('keeps focus inside the prompt when readonly hides the focused queue action', async () => {
  const el = await fixture<LyraPromptInput>(html`
    <lr-prompt-input .queue=${[{ id: 'one', value: 'First' }, { id: 'two', value: 'Second' }]}></lr-prompt-input>
  `);
  const queue = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-prompt-queue')!;
  await queue.updateComplete;
  const send = queue.shadowRoot!.querySelector<HTMLElement>('[data-action="send"]')!;
  await focusByKeyboard(send);
  expect(queue.shadowRoot!.activeElement === send).to.equal(true);

  el.readonly = true;
  await el.updateComplete;
  await queue.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(getComputedStyle(queue.shadowRoot!.querySelector('[part="actions"]')!).display).to.equal('none');
  expect(queue.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

for (const part of ['retry-button', 'remove-button'] as const) {
  it(`moves focus to the editor when readonly takes away the focused attachment ${part}`, async () => {
    const el = await fixture<LyraPromptInput>(html`
      <lr-prompt-input .attachments=${[{ attachmentId: 'a', name: 'notes.txt', status: 'error' }]}></lr-prompt-input>
    `);
    const chip = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-attachment-chip')!;
    await chip.updateComplete;
    const button = chip.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    await focusByKeyboard(button);
    expect(chip.shadowRoot!.activeElement === button).to.equal(true);

    el.readonly = true;
    await el.updateComplete;
    await chip.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(el.input!.matches(':focus')).to.equal(true);
  });
}

it('leaves focus alone when it is outside the prompt while readonly changes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><button type="button">Outside</button>
      <lr-prompt-input .attachments=${[{ attachmentId: 'a', name: 'notes.txt', status: 'error' }]}></lr-prompt-input></div>
  `);
  const outside = wrapper.querySelector('button')!;
  const el = wrapper.querySelector<LyraPromptInput>('lr-prompt-input')!;
  await focusByKeyboard(outside);
  el.readonly = true;
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(document.activeElement === outside).to.equal(true);
});

it('keeps a value that a native change listener sets', async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input></lr-prompt-input>`);
  el.addEventListener('change', () => { el.value = 'corrected'; });
  await focusByKeyboard(el);
  await sendKeys({ type: 'typed' });
  const changed = oneEvent(el, 'lr-change');
  el.blur();
  expect((await changed).detail.value, 'the event reports the edit').to.equal('typed');
  await el.updateComplete;
  expect(el.value).to.equal('corrected');
});

it('reports the typed text in lr-input when a native input listener replaces it', async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input></lr-prompt-input>`);
  el.addEventListener('input', () => { el.value = 'corrected'; });
  const details: string[] = [];
  el.addEventListener('lr-input', event => details.push(event.detail.value));
  await focusByKeyboard(el);
  await sendKeys({ type: 'x' });
  await el.updateComplete;
  expect(details).to.deep.equal(['x']);
  expect([el.value, el.input!.value]).to.deep.equal(['corrected', 'corrected']);
});

it('applies range and selection calls to a value set in the same task', async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input value="old"></lr-prompt-input>`);
  el.value = 'new';
  el.setRangeText('!', 3, 3);
  expect(el.value).to.equal('new!');
  el.value = 'longer text';
  el.setSelectionRange(7, 11);
  await el.updateComplete;
  expect([el.selectionStart, el.selectionEnd, el.input!.value]).to.deep.equal([7, 11, 'longer text']);
});

for (const slot of ['toolbar', 'start', 'chips', 'end']) {
  it(`keeps the draft when the application's own field in the ${slot} slot is edited`, async () => {
    const el = await fixture<LyraPromptInput>(html`<lr-prompt-input value="unsent draft">
      <lr-chat-composer slot=${slot}></lr-chat-composer><input slot=${slot} aria-label="Plain">
    </lr-prompt-input>`);
    const field = el.querySelector<LyraChatComposer>('lr-chat-composer')!;
    const plain = el.querySelector('input')!;
    await field.updateComplete;
    const heard: string[] = [];
    for (const type of ['input', 'change', 'lr-input', 'lr-change', 'lr-submit'] as const) {
      el.addEventListener(type, event => heard.push(`${type} ${(event.target as Element).localName}`));
    }
    field.input!.value = 'x';
    for (const type of ['input', 'change']) {
      field.input!.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
      plain.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    }
    field.shadowRoot!.querySelector<HTMLButtonElement>('[part="action-button"]')!.click();
    await el.updateComplete;
    expect([el.value, el.input!.value]).to.deep.equal(['unsent draft', 'unsent draft']);
    expect(heard).to.deep.equal([
      'input lr-chat-composer', 'lr-input lr-chat-composer', 'input input',
      'change lr-chat-composer', 'lr-change lr-chat-composer', 'change input', 'lr-submit lr-chat-composer',
    ]);
  });
}
