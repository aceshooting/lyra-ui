import { sinkTexts } from '../../../../test/announcements.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-file-input.js';
import { LyraFileInput } from '../../lr-file-input.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { suppressNativeFileChooser, makeFile, makeSizedFile, dropWith, dragEnterWith, dragLeave } from '../../../../test/file-input-fixtures.js';

before(() => window.addEventListener("click", suppressNativeFileChooser, true));

after(() => window.removeEventListener("click", suppressNativeFileChooser, true));

function sinkElement(politeness: "polite" | "assertive"): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`
  );
}

/** Simulates dropping a folder. A real `DataTransfer` cannot host a synthetic directory entry
 *  (`items.add()` only accepts `File`s), so this fakes the minimal shape `onDrop` actually reads
 *  off `dataTransfer` -- `.files` (empty, no real files were dropped) and `.items` (one entry
 *  whose `webkitGetAsEntry()` reports a directory), matching the plain-object faking convention
 *  `dropWith`/`dragEnterWith` already use via `Object.defineProperty`. */
function dropFolderWith(el: HTMLElement, folderName: string): void {
  const fakeDataTransfer = {
    files: [] as unknown as FileList,
    items: [
      {
        kind: "file",
        webkitGetAsEntry: () => ({ isDirectory: true, name: folderName }),
      },
    ],
  };
  const ev = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: fakeDataTransfer });
  el.dispatchEvent(ev);
}

function dropEntriesWith(el: HTMLElement, entries: readonly unknown[]): void {
  const fakeDataTransfer = {
    files: [] as unknown as FileList,
    items: entries.map((entry) => ({
      kind: "file",
      webkitGetAsEntry: () => entry,
    })),
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: fakeDataTransfer });
  el.dispatchEvent(event);
}

expectLocaleFallback('ar-EG', ['fileInputAccepted', 'fileInputDefaultLabel', 'fileInputRejected', 'fileInputRejectedType', 'removeWithContext']);

it("renders byte-identical drag accept/reject colors to the pre-hatch shared tokens when the component-scoped cssprops are unset", async () => {
  function resolvedIn(
    root: ShadowRoot,
    declaration: string,
    property: string
  ): string {
    const probe = document.createElement("span");
    probe.setAttribute("style", declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(getComputedStyle(base).borderTopColor).to.equal(
    resolvedIn(
      el.shadowRoot!,
      "border-color: var(--lr-color-success)",
      "border-top-color"
    )
  );
});

it("keeps drag accept and reject previews distinguishable without color", async () => {
  await setForcedColors("active");
  try {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

    base.setAttribute("data-drag-state", "accept");
    const accept = getComputedStyle(base);
    expect(accept.borderStyle).to.equal("double");
    expect(accept.outlineStyle).to.equal("solid");

    base.setAttribute("data-drag-state", "reject");
    const reject = getComputedStyle(base);
    expect(reject.borderStyle).to.equal("dotted");
    expect(reject.outlineStyle).to.equal("double");
  } finally {
    await setForcedColors("none");
  }
});

it("keeps the gap and radius hooks opt-in, inheritable, and subordinate to the small size gap hook", async () => {
  const defaultEl = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const themedWrapper = (await fixture(html`
    <div style="--lr-file-input-gap: 19px; --lr-file-input-radius: 23px">
      <lr-file-input></lr-file-input>
    </div>
  `)) as HTMLElement;
  const themedEl = themedWrapper.querySelector(
    "lr-file-input"
  ) as LyraFileInput;
  const compactEl = (
    await fixture(html`
      <div style="--lr-file-input-gap: 19px">
        <lr-file-input
          size="s"
          style="--lr-file-input-compact-gap: 7px"
        ></lr-file-input>
      </div>
    `)
  ).querySelector("lr-file-input") as LyraFileInput;
  const compactFallbackEl = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;

  const dropzoneGap = (el: LyraFileInput) =>
    getComputedStyle(
      el.shadowRoot!.querySelector(".dropzone-content") as HTMLElement
    ).rowGap;
  const dropzoneRadius = (el: LyraFileInput) =>
    getComputedStyle(
      el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement
    ).borderTopLeftRadius;

  // These are the pre-hook defaults: --lr-space-xs and --lr-radius.
  expect(dropzoneGap(defaultEl)).to.equal("4px");
  expect(dropzoneRadius(defaultEl)).to.equal("8px");
  expect(dropzoneGap(themedEl)).to.equal("19px");
  expect(dropzoneRadius(themedEl)).to.equal("23px");
  expect(dropzoneGap(compactEl)).to.equal("7px");
  expect(dropzoneGap(compactFallbackEl)).to.equal("4px");
});

it("resolves the shared --lr-opacity-disabled token on the disabled dropzone", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled style="--lr-opacity-disabled: 0.37"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  expect(getComputedStyle(base).opacity).to.equal("0.37");
});

it("hides the status live region with the shared sr-only geometry", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  expect(status.classList.contains("sr-only")).to.be.true;
  const computed = getComputedStyle(status);

  expect(computed.position).to.equal("absolute");
  expect(computed.inlineSize).to.equal("1px");
  expect(computed.blockSize).to.equal("1px");
  expect(computed.clipPath).to.equal("inset(50%)");
  expect(computed.overflow).to.equal("hidden");
});

it("is accessible", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  await expect(el).to.be.accessible();
});

it("renders standard error chrome in the form-control frame and describes the semantic dropzone", async () => {
  const el = (await fixture(html`
    <lr-file-input
      label="Supporting documents"
      hint="PDF or image files only"
      error-text="Choose at least one supported document."
    ></lr-file-input>
  `)) as LyraFileInput;
  const root = el.shadowRoot!;
  const frame = root.querySelector<HTMLElement>('[part~="form-control"]');
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');

  expect(frame?.getAttribute("part") ?? "").to.contain("form-control");
  expect(error?.id ?? "").to.equal("file-input-error");
  expect(error?.textContent ?? "").to.contain(
    "Choose at least one supported document."
  );
  expect(!(error?.hasAttribute("hidden") ?? true)).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");
  await expect(el).to.be.accessible();
});

it("keeps the opt-in error chrome hidden and unassociated when no error source is supplied", async () => {
  const el = (await fixture(
    html`<lr-file-input hint="PDF or image files only"></lr-file-input>`
  )) as LyraFileInput;
  const root = el.shadowRoot!;
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');

  expect(el.withError).to.equal(false);
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");

  el.errorText = "Choose at least one supported document.";
  await el.updateComplete;
  expect(!(error?.hasAttribute("hidden") ?? true)).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  el.errorText = "";
  await el.updateComplete;
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");
});

it("updates a slotted error description when the authored error content is removed", async () => {
  const el = (await fixture(
    html`<lr-file-input hint="PDF or image files only"></lr-file-input>`
  )) as LyraFileInput;
  const root = el.shadowRoot!;
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');
  const errorSlot = root.querySelector<HTMLSlotElement>('slot[name="error"]');
  expect(errorSlot?.name ?? "").to.equal("error");

  const authoredError = document.createElement("strong");
  authoredError.slot = "error";
  authoredError.textContent = "The document service rejected this upload.";
  const added = oneEvent(errorSlot!, "slotchange");
  el.append(authoredError);
  await added;
  await el.updateComplete;

  expect(
    errorSlot!
      .assignedElements({ flatten: true })
      .map((element) => element.textContent)
  ).to.deep.equal(["The document service rejected this upload."]);
  expect(!(error?.hasAttribute("hidden") ?? true)).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  const removed = oneEvent(errorSlot!, "slotchange");
  authoredError.remove();
  await removed;
  await el.updateComplete;

  expect(errorSlot!.assignedElements({ flatten: true }).length).to.equal(0);
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");
});

it("renders intrinsic and custom validity errors, preserves a custom error through reset, and clears it explicitly", async () => {
  const form = (await fixture(html`
    <form>
      <lr-file-input required hint="PDF or image files only"></lr-file-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector<LyraFileInput>("lr-file-input")!;
  const root = el.shadowRoot!;
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');

  expect(el.reportValidity()).to.equal(false);
  await el.updateComplete;
  expect(error?.textContent ?? "").to.contain(el.validationMessage);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  el.files = [makeFile("document.pdf", "application/pdf")];
  await el.updateComplete;
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint file-input-required"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");

  form.reset();
  await el.updateComplete;
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);

  el.setCustomValidity("The document service rejected this upload.");
  await el.updateComplete;
  expect(error?.textContent ?? "").to.contain(
    "The document service rejected this upload."
  );
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint file-input-required"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  form.reset();
  await el.updateComplete;
  expect(el.validationMessage).to.equal(
    "The document service rejected this upload."
  );
  expect(error?.textContent ?? "").to.contain(
    "The document service rejected this upload."
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  el.resetValidity();
  await el.updateComplete;
  expect(el.validity.customError).to.equal(false);
  expect(el.validity.valueMissing).to.equal(true);
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint file-input-required"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");
});

it("announces accept/reject drag state changes via the shared polite light-DOM region", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  // The retained part is a styling/inspection mirror only -- a live region inside a shadow root is
  // not reliably announced, and leaving it live would double-announce where it *is* honored.
  expect(status.getAttribute("aria-live")).to.equal(null);
  expect(status.getAttribute("role")).to.equal(null);
  expect(status.getAttribute("aria-hidden")).to.equal("true");
  expect(status.textContent).to.equal("");
  expect(
    sinkTexts("polite"),
    "mounting must not announce a resting state"
  ).to.deep.equal([]);

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("Release to add the file.");
  expect(sinkTexts("polite")).to.deep.equal(["Release to add the file."]);

  el.allowedMimeTypes = ["application/pdf"];
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("This file type is not accepted.");
  expect(sinkTexts("polite")).to.include("This file type is not accepted.");
});

it("announces a repeated identical drag state twice instead of silently rewriting one text node", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  dragLeave(base);
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;

  expect(
    sinkTexts("polite").filter((text) => text === "Release to add the file.")
      .length,
    "an identical repeat must be a second addition so assistive tech reads it again"
  ).to.equal(2);
});

it("ref-counts the shared sinks away once the last file input disconnects", async () => {
  const first = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const second = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  expect(
    sinkElement("polite") !== null,
    "a connected file input holds the polite sink"
  ).to.be.true;
  expect(sinkElement("assertive") !== null, "and the assertive sink").to.be
    .true;
  first.remove();
  expect(
    sinkElement("polite") !== null,
    "a still-connected file input keeps them mounted"
  ).to.be.true;
  second.remove();
  expect(
    sinkElement("polite") === null,
    "the last disconnect unmounts the polite sink"
  ).to.be.true;
  expect(sinkElement("assertive") === null, "and the assertive one").to.be.true;
});

it("localizes the drag-preview live-region announcements via this.localize(), not hardcoded English", async () => {
  const el = (await fixture(
    html`<lr-file-input
      .strings=${{
        dropzoneReleaseToAdd: "Relâchez pour ajouter le fichier.",
        dropzoneRejectedType: "Ce type de fichier n'est pas accepté.",
      }}
    ></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("Relâchez pour ajouter le fichier.");

  el.allowedMimeTypes = ["application/pdf"];
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("Ce type de fichier n'est pas accepté.");
});

it("announces accepted and rejected selection outcomes through the live region", async () => {
  const el = (await fixture(
    html`<lr-file-input
      multiple
      .allowedMimeTypes=${["text/csv"]}
    ></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;

  const accepted = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("ok.csv", "text/csv")]);
  await accepted;
  await el.updateComplete;
  expect(status.textContent).to.equal("1 file added.");

  const mixed = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("ok.csv", "text/csv"),
    makeFile("bad.png", "image/png"),
  ]);
  await mixed;
  await el.updateComplete;
  expect(status.textContent).to.equal("1 file added. 1 file rejected.");

  const plural = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("one.csv", "text/csv"),
    makeFile("two.csv", "text/csv"),
    makeFile("one.png", "image/png"),
    makeFile("two.png", "image/png"),
  ]);
  await plural;
  await el.updateComplete;
  expect(status.textContent).to.equal("2 files added. 2 files rejected.");
});

it("does not replay an old selection result when a later drag preview ends", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input></lr-file-input>`
  );
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const selected = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("ok.csv", "text/csv")]);
  await selected;
  await el.updateComplete;
  expect(
    sinkTexts("polite").filter((text) => text === "1 file added.").length
  ).to.equal(1);

  dragEnterWith(base, [makeFile("next.csv", "text/csv")]);
  await el.updateComplete;
  dragLeave(base);
  await el.updateComplete;

  expect(
    sinkTexts("polite").filter((text) => text === "Release to add the file.")
      .length
  ).to.equal(1);
  expect(
    sinkTexts("polite").filter((text) => text === "1 file added.").length
  ).to.equal(1);
});

it("treats a completed rejected selection as validity interaction", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input required accept="text/csv"></lr-file-input>
  `);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const rejected = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await rejected;
  await el.updateComplete;

  expect(el.files).to.deep.equal([]);
  expect(el.validity.valueMissing).to.be.true;
  expect(el.matches(":state(user-invalid)")).to.be.true;
  expect(base.getAttribute("aria-invalid")).to.equal("true");
  expect((el.shadowRoot!.querySelector('[part="error"]') as HTMLElement).hidden)
    .to.be.false;
});

it("formats accepted and rejected result counts with the effective locale", async () => {
  const el = (await fixture(html`
    <lr-file-input
      lang="ar-EG"
      multiple
      .allowedMimeTypes=${["text/csv"]}
    ></lr-file-input>
  `)) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  const result = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("one.csv", "text/csv"),
    makeFile("two.csv", "text/csv"),
    makeFile("one.png", "image/png"),
    makeFile("two.png", "image/png"),
  ]);
  await result;
  await el.updateComplete;
  expect(status.textContent).to.contain("٢");
  expect(status.textContent).to.not.contain("2");
});

it("renders no visible rejection region before any rejection has occurred", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  expect(el.shadowRoot!.querySelector('[part="rejection"]') === null).to.be
    .true;
});

it("renders a visible, per-reason rejection region naming the rejected file (regression -- rejection feedback was sr-only and count-only before)", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection != null).to.equal(true);
  // Visible text, so it stays readable in the accessibility tree without a shadow live role; the
  // interrupting announcement goes through the shared light-DOM assertive region instead, which is
  // the one assistive tech actually observes.
  expect(rejection.getAttribute("role")).to.equal(null);
  expect(rejection.getAttribute("aria-hidden")).to.equal(null);
  expect(rejection.textContent).to.contain(
    "bad.png: this file type is not accepted."
  );
  expect(sinkTexts("assertive")).to.deep.equal([
    "bad.png: this file type is not accepted.",
  ]);
});

it("keeps the visible rejection region separate from, and in addition to, the sr-only status summary", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;

  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(status.classList.contains("sr-only")).to.be.true;
  expect(status.textContent).to.equal("1 file rejected.");
  expect(rejection.classList.contains("sr-only")).to.be.false;
});

it("uses a distinct localized message for a size rejection than a type rejection", async () => {
  const el = (await fixture(
    html`<lr-file-input max-file-size="4"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeSizedFile("big.csv", "text/csv", 10)]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain("big.csv: this file is too large.");
});

it("names each rejected file individually when multiple is false and more than one file is dropped", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("a.csv", "text/csv"),
    makeFile("b.csv", "text/csv"),
  ]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain(
    "a.csv: only one file can be selected at a time."
  );
  expect(rejection.textContent).to.contain(
    "b.csv: only one file can be selected at a time."
  );
});

it("wires the now-referenced fileInputFolderRejected key into the visible rejection region for a dropped folder", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const evPromise = oneEvent(el, "lr-files");
  dropFolderWith(base, "My Folder");
  const ev = await evPromise;
  expect(ev.detail.rejected.length).to.equal(1);
  expect(ev.detail.rejected[0].reason).to.equal("directory");
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain("Folders are not accepted here.");
});

it("localizes the new per-reason rejection messages via .strings, not hardcoded English", async () => {
  const el = (await fixture(
    html`<lr-file-input
      .allowedMimeTypes=${["text/csv"]}
      .strings=${{
        fileInputRejectedType: "{filename} : type de fichier refusé.",
      }}
    ></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain("bad.png : type de fichier refusé.");
});

it("clears the visible rejection region once a subsequent drop is fully accepted", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  let ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="rejection"]')).to.exist;

  ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("ok.csv", "text/csv")]);
  await ev;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="rejection"]') === null).to.be
    .true;
});

it("is accessible with the visible rejection region populated", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

const fileInputBaseChrome = (el: LyraFileInput) => {
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const s = getComputedStyle(base);
  return {
    paddingTop: s.paddingTop,
    paddingLeft: s.paddingLeft,
    rowGap: s.rowGap,
    fontSize: s.fontSize,
    borderTopWidth: s.borderTopWidth,
    borderTopStyle: s.borderTopStyle,
  };
};

it("defaults to medium dropzone geometry when size is unset", async () => {
  const implicit = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const explicit = (await fixture(
    html`<lr-file-input .size=${undefined}></lr-file-input>`
  )) as LyraFileInput;

  expect(implicit.hasAttribute("compact")).to.be.false;
  expect(fileInputBaseChrome(explicit)).to.deep.equal(
    fileInputBaseChrome(implicit)
  );

  const chrome = fileInputBaseChrome(implicit);
  expect(chrome.paddingTop).to.equal("16px"); // --lr-space-l
  expect(chrome.borderTopWidth).to.equal("2px"); // --lr-border-width-medium
  expect(chrome.borderTopStyle).to.equal("dashed");
});

it("reflects small size and tightens the dropzone padding/font, keeping the dashed border", async () => {
  const el = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  expect(el.getAttribute("size")).to.equal("s");
  const chrome = fileInputBaseChrome(el);
  expect(chrome.paddingTop).to.equal("12px"); // Small-size padding.
  expect(chrome.fontSize).to.equal("13px"); // Small-size font.
  // still a dashed dropzone -- size="s" is a density knob, not a chrome removal.
  expect(chrome.borderTopStyle).to.equal("dashed");
});

it("lets a consumer retune the small size values through --lr-file-input-compact-*", async () => {
  const el = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  el.style.setProperty("--lr-file-input-compact-padding", "3px");
  el.style.setProperty("--lr-file-input-compact-font-size", "9px");
  await el.updateComplete;
  const chrome = fileInputBaseChrome(el);
  expect(chrome.paddingTop).to.equal("3px");
  expect(chrome.fontSize).to.equal("9px");
});

it("is accessible at the small size", async () => {
  const el = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  await expect(el).to.be.accessible();
});

it("uses canonical small-size padding by default", async () => {
  const small = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  // The small tier uses --lr-space-m when no override is supplied.
  expect(fileInputBaseChrome(small).paddingTop).to.equal("12px");
});

it("keeps arbitrary slotted controls outside the dropzone button and does not open the picker from them", async () => {
  const el = (await fixture(html`
    <lr-file-input>
      <button type="button">Configure upload</button>
    </lr-file-input>
  `)) as LyraFileInput;
  const slottedButton = el.querySelector("button")!;
  const dropzoneButton = el.shadowRoot!.querySelector(
    '[part~="file-input"]'
  ) as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let pickerClicks = 0;
  input.addEventListener("click", () => pickerClicks++);

  slottedButton.click();

  expect(pickerClicks).to.equal(0);
  expect(dropzoneButton.tagName).to.equal("BUTTON");
  expect(dropzoneButton.contains(slottedButton)).to.be.false;
  await expect(el).to.be.accessible();
});

it("activates the picker from its visible label without double-activating a rich label control", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input label="Attachments">
      <button slot="label" type="button">Configure</button>
    </lr-file-input>
  `);
  const label = el.shadowRoot!.querySelector(
    "#file-input-label"
  ) as HTMLLabelElement;
  const richControl = el.querySelector("button")!;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let pickerClicks = 0;
  let richClicks = 0;
  input.addEventListener("click", () => pickerClicks++);
  richControl.addEventListener("click", () => richClicks++);

  label.click();
  expect(pickerClicks).to.equal(1);
  richControl.click();
  expect(richClicks).to.equal(1);
  expect(
    pickerClicks,
    "interactive label content keeps its own action only"
  ).to.equal(1);
});

it("ignores a terminal native file selection that arrives after the host becomes disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  const transfer = new DataTransfer();
  transfer.items.add(makeFile("late.csv", "text/csv"));
  input.files = transfer.files;
  let emissions = 0;
  el.addEventListener("lr-files", () => emissions++);

  el.disabled = true;
  await el.updateComplete;
  input.dispatchEvent(new Event("change", { bubbles: true }));

  expect(emissions).to.equal(0);
  expect(input.value).to.equal("");
});

it("contains long label, hint, and dropzone content inside a 320px allocation", async () => {
  const longContent = "Upload".repeat(300);
  const wrapper = (await fixture(html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-file-input .label=${longContent} .hint=${longContent}
        >${longContent}</lr-file-input
      >
    </div>
  `)) as HTMLElement;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
});

it("reports synchronous directory and file-reader failures without accepting a partial folder", async () => {
  const cases = [
    {
      name: "directory-reader",
      entry: {
        isDirectory: true,
        isFile: false,
        name: "unreadable-directory",
        createReader: () => ({
          readEntries: () => { throw new Error("directory read failed"); },
        }),
      },
    },
    {
      name: "file-reader",
      entry: (() => {
        let batch = 0;
        const child = {
          isDirectory: false,
          isFile: true,
          name: "unreadable-file.txt",
          file: () => { throw new Error("file read failed"); },
        };
        return {
          isDirectory: true,
          isFile: false,
          name: "folder-with-unreadable-file",
          createReader: () => ({
            readEntries: (success: (entries: unknown[]) => void) => {
              success(batch++ === 0 ? [child] : []);
            },
          }),
        };
      })(),
    },
  ] as const;

  for (const candidate of cases) {
    const el = await fixture<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
    const result = oneEvent(el, "lr-files");
    dropEntriesWith(base, [candidate.entry]);
    const event = await result;
    expect(event.detail.files, candidate.name).to.deep.equal([]);
    expect(event.detail.rejected, candidate.name).to.have.length(1);
    expect(event.detail.rejected[0].reason, candidate.name).to.equal("read");
  }
});

it("rejects an over-budget root item list atomically even when it contains no readable folder name", async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const result = oneEvent(el, "lr-files");
  dropEntriesWith(base, Array.from({ length: 10_001 }, () => null));
  const event = await result;

  expect(event.detail.files).to.deep.equal([]);
  expect(event.detail.rejected).to.have.length(1);
  expect(event.detail.rejected[0].reason).to.equal("limit");
  expect(event.detail.rejected[0].file.name).to.equal("");
});

it("cancels an in-flight folder traversal when the control becomes disabled", async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  let finishBatch: ((entries: unknown[]) => void) | undefined;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "pending-folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        finishBatch = success;
      },
    }),
  };
  let emitted = 0;
  el.addEventListener("lr-files", () => emitted++);
  dropEntriesWith(base, [directory]);
  await waitUntil(() => finishBatch !== undefined, "folder reader was not started");

  el.disabled = true;
  finishBatch!([]);
  await el.updateComplete;
  await Promise.resolve();

  expect(el.files).to.deep.equal([]);
  expect(emitted).to.equal(0);
});

it("contains a synthetic dropzone focus delivered during same-task disablement", async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input></lr-file-input>`);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  let relayed = 0;
  el.addEventListener("focus", () => relayed++);
  el.disabled = true;
  base.dispatchEvent(new FocusEvent("focus"));
  expect(relayed).to.equal(0);
});

expectStaleAttribute('lr-file-input', 'accessible-label');
