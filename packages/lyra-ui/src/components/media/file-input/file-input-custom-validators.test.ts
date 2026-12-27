import { sinkTexts } from '../../../../test/announcements.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-file-input.js';
import { LyraFileInput } from '../../lr-file-input.js';
import { resolveValidityAnchor } from '../../../internal/anchored-validity.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { suppressNativeFileChooser, makeFile, makeSizedFile, dropWith, dragEnterWith, dragLeave } from '../../../../test/file-input-fixtures.js';

before(() => window.addEventListener("click", suppressNativeFileChooser, true));

after(() => window.removeEventListener("click", suppressNativeFileChooser, true));

expectLocaleFallback('ar-EG', ['fileInputAccepted', 'fileInputDefaultLabel', 'fileInputRejected', 'fileInputRejectedType', 'removeWithContext']);

describe('retired accessible-label attribute', () => {
  it('ignores old attribute changes while retaining native host-name precedence', async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input accessible-label="Retired"></lr-file-input>`);
    await el.updateComplete;
    const name = () => el.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute('aria-label');
    expect(name()).not.to.equal('Retired');
    Reflect.set(el, 'accessibleLabel', 'Programmatic');
    await el.updateComplete;
    expect(name()).not.to.equal('Programmatic');
    el.setAttribute('accessible-label', 'Changed retired');
    await el.updateComplete;
    expect(name()).not.to.equal('Programmatic');
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(name()).to.equal('Drop files here or click to browse');
    el.removeAttribute('accessible-label');
    await el.updateComplete;
    expect(name()).to.equal('Drop files here or click to browse');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(name()).not.to.equal('Programmatic');
  });
});

describe("reviewed Web Awesome Pro file-input surface", () => {
  it("exposes reviewed defaults and forwards capture to the native picker", async () => {
    const el = (await fixture(html`
      <lr-file-input accept="image/*" capture="environment"></lr-file-input>
    `)) as LyraFileInput;
    const input = el.shadowRoot!.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;

    expect(el.capture).to.equal("environment");
    expect(input.getAttribute("capture")).to.equal("environment");
    expect(el.files).to.deep.equal([]);
    expect(el.fileCount).to.equal(0);
    expect(el.dragging).to.be.false;
    expect(el.hint).to.equal("");
    expect(el.label).to.equal("");
    expect(el.name).to.equal(null);
    expect(el.required).to.be.false;
    expect(el.size).to.equal("m");
    expect(el.validators).to.deep.equal([]);
    expect(el.withError).to.be.false;
    expect(el.withHint).to.be.false;
    expect(el.withLabel).to.be.false;
    expect(
      el.validationTarget === el.shadowRoot!.querySelector('[part~="file-input"]')
    ).to.equal(true);
  });

  it("keeps dragging and fileCount readonly and derived from real state", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;

    const descriptor = Object.getOwnPropertyDescriptor(LyraFileInput.prototype, 'fileCount');
    expect(typeof descriptor?.get).to.equal('function');
    expect(descriptor?.set).to.equal(undefined);
    expect(Reflect.set(el, 'fileCount', 4)).to.be.false;
    // A binding that spreads every property may write the drag state; the write is ignored.
    expect(() => Object.assign(el, { dragging: true })).not.to.throw();
    expect(el.fileCount).to.equal(0);
    expect(el.dragging).to.equal(false);

    el.files = [makeFile("one.txt", "text/plain")];
    await el.updateComplete;
    expect(el.fileCount).to.equal(1);

    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
    dragEnterWith(base, [makeFile("two.txt", "text/plain")]);
    await el.updateComplete;
    expect(el.dragging).to.equal(true);
    Object.assign(el, { dragging: false });
    await el.updateComplete;
    expect(el.dragging).to.equal(true);
    expect(el.hasAttribute("dragging")).to.equal(true);
    dragLeave(base);
    await el.updateComplete;
    expect(el.dragging).to.equal(false);
    expect(el.hasAttribute("dragging")).to.equal(false);
  });

  it("uses a writable validationTarget override and restores the default anchor with undefined", async () => {
    const el = (await fixture(
      html`<lr-file-input required></lr-file-input>`
    )) as LyraFileInput;
    const defaultTarget = el.shadowRoot!.querySelector(
      '[part~="file-input"]'
    ) as HTMLElement;
    const override = document.createElement("span");
    el.shadowRoot!.append(override);

    expect(el.validationTarget === defaultTarget).to.equal(true);
    expect(resolveValidityAnchor(el) === el.validationTarget).to.equal(true);

    el.validationTarget = override;
    expect(el.validationTarget === override).to.equal(true);
    expect(resolveValidityAnchor(el) === el.validationTarget).to.equal(true);
    expect(() => el.setCustomValidity("Rejected")).to.not.throw();

    el.validationTarget = undefined;
    expect(el.validationTarget === defaultTarget).to.equal(true);
    expect(resolveValidityAnchor(el) === el.validationTarget).to.equal(true);
  });

  it("stores accepted files, renders the full file-list parts, and emits native input/change before lr-files", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple></lr-file-input>`
    )) as LyraFileInput;
    const dropzone = el.shadowRoot!.querySelector(
      '[part~="dropzone"]'
    ) as HTMLElement;
    const events: string[] = [];
    for (const name of ["input", "change", "lr-files"]) {
      el.addEventListener(name, (event) => {
        events.push(name);
        if (name !== "lr-files")
          expect(event).to.be.instanceOf(Event).and.not.instanceOf(CustomEvent);
      });
    }
    const result = oneEvent(el, "lr-files");
    dropWith(dropzone, [
      makeFile("a.csv", "text/csv"),
      makeSizedFile("b.csv", "text/csv", 2048),
    ]);
    await result;
    await el.updateComplete;

    expect(events).to.deep.equal(["input", "change", "lr-files"]);
    expect(el.files.map((file) => file.name)).to.deep.equal(["a.csv", "b.csv"]);
    expect(el.fileCount).to.equal(2);
    for (const part of [
      "file-input",
      "dropzone",
      "dropzone-icon",
      "dropzone-text",
      "file-list",
      "file",
      "file-details",
      "file-icon",
      "file-name",
      "file-size",
      "file-thumbnail",
      "remove-button",
    ]) {
      expect(el.shadowRoot!.querySelector(`[part~="${part}"]`), part).to.exist;
    }
    expect(
      el.shadowRoot!.querySelector('[part~="file-size"]')!.textContent
    ).to.match(/\d B$/);
  });

  it("keeps programmatic files silent while synchronizing form submission and required validity", async () => {
    const form = (await fixture(html`
      <form>
        <lr-file-input name="upload" required></lr-file-input>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-file-input") as LyraFileInput;
    let events = 0;
    el.addEventListener("input", () => events++);
    el.addEventListener("change", () => events++);

    expect(el.checkValidity()).to.be.false;
    expect(el.validity.valueMissing).to.be.true;
    const file = makeFile("report.csv", "text/csv");
    el.files = [file];
    await el.updateComplete;

    expect(events).to.equal(0);
    expect(el.checkValidity()).to.be.true;
    const submitted = new FormData(form).get("upload");
    expect(submitted).to.be.instanceOf(File);
    expect((submitted as File).name).to.equal("report.csv");

    el.setCustomValidity("Rejected by the server.");
    expect(el.validationMessage).to.equal("Rejected by the server.");
    expect(el.checkValidity()).to.be.false;
    el.resetValidity();
    expect(el.checkValidity()).to.be.true;
    // A nullable binding clears the custom error like an empty message.
    el.setCustomValidity("Rejected again.");
    Reflect.apply(el.setCustomValidity, el, [null]);
    expect(el.validity.customError).to.equal(false);
    expect(el.validationMessage).to.equal("");
  });

  it("removes files through the public part and emits native input/change", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple></lr-file-input>`
    )) as LyraFileInput;
    el.files = [makeFile("a.csv", "text/csv"), makeFile("b.csv", "text/csv")];
    await el.updateComplete;
    const events: string[] = [];
    el.addEventListener("input", () => events.push("input"));
    el.addEventListener("change", () => events.push("change"));

    (
      el.shadowRoot!.querySelector(
        '[part~="remove-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;

    expect(el.files.map((file) => file.name)).to.deep.equal(["b.csv"]);
    expect(events).to.deep.equal(["input", "change"]);
  });

  it("inherits a 20px host font at the remove control and its 1em glyph", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple style="font-size: 20px"></lr-file-input>`
    )) as LyraFileInput;
    el.files = [makeFile("a.csv", "text/csv")];
    await el.updateComplete;
    const remove = el.shadowRoot!.querySelector('[part~="remove-button"]') as HTMLButtonElement;
    const glyph = remove.querySelector("svg") as SVGElement;

    expect(getComputedStyle(remove).fontSize).to.equal("20px");
    expect(getComputedStyle(glyph).width).to.equal("20px");
    expect(getComputedStyle(glyph).height).to.equal("20px");
  });

  it("renders label, hint, error, and dropzone chrome on the first SSR-hinted render", async () => {
    const el = (await fixture(html`
      <lr-file-input
        with-label
        with-hint
        label="Documents"
        hint="PDF only"
        error-text="Choose at least one document."
      >
        <span slot="dropzone">Choose documents</span>
      </lr-file-input>
    `)) as LyraFileInput;
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelector('[part~="form-control-label"]')!.textContent
    ).to.contain("Documents");
    expect(
      el.shadowRoot!.querySelector('[part~="hint"]')!.textContent
    ).to.contain("PDF only");
    expect(
      el.shadowRoot!.querySelector('[part~="error"]')!.textContent
    ).to.contain("Choose at least one document.");
    expect(el.shadowRoot!.querySelector('slot[name="dropzone"]')).to.exist;
    expect(el.shadowRoot!.querySelectorAll('[part~="form-control-label"]').length).to.equal(1);
  });

  it("uses with-error to render and associate rich slotted error content on the first SSR-hinted render", async () => {
    const el = (await fixture(html`
      <lr-file-input with-error>
        <strong slot="error">Choose at least one supporting document.</strong>
      </lr-file-input>
    `)) as LyraFileInput;
    await el.updateComplete;

    const root = el.shadowRoot!;
    const error = root.querySelector<HTMLElement>('[part~="error"]');
    const errorSlot = root.querySelector<HTMLSlotElement>('slot[name="error"]');
    const base = root.querySelector<HTMLElement>('[part~="file-input"]');

    expect(el.withError).to.equal(true);
    expect(
      errorSlot
        ?.assignedElements({ flatten: true })
        .map((element) => element.textContent)
    ).to.deep.equal(["Choose at least one supporting document."]);
    expect(error?.hasAttribute("hidden") ?? true).to.equal(false);
    expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
      "file-input-error"
    );
    expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");
    await expect(el).to.be.accessible();
  });

  it("reflects dragging while a drag session is active and resets it after drop", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    const dropzone = el.shadowRoot!.querySelector(
      '[part~="dropzone"]'
    ) as HTMLElement;
    dragEnterWith(dropzone, [makeFile("a.csv", "text/csv")]);
    await el.updateComplete;
    expect(el.dragging).to.be.true;
    expect(el.hasAttribute("dragging")).to.be.true;
    expect(el.matches(":state(dragging)")).to.be.true;

    const result = oneEvent(el, "lr-files");
    dropWith(dropzone, [makeFile("a.csv", "text/csv")]);
    await result;
    expect(el.dragging).to.be.false;
    expect(el.hasAttribute("dragging")).to.be.false;
  });

  it("recursively adds files from a dropped folder in multiple mode", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple></lr-file-input>`
    )) as LyraFileInput;
    const dropzone = el.shadowRoot!.querySelector(
      '[part~="dropzone"]'
    ) as HTMLElement;
    const nested = makeFile("nested.csv", "text/csv");
    let read = false;
    const directory = {
      isDirectory: true,
      isFile: false,
      name: "folder",
      createReader: () => ({
        readEntries: (success: (entries: unknown[]) => void) => {
          if (read) success([]);
          else {
            read = true;
            success([
              {
                isDirectory: false,
                isFile: true,
                name: nested.name,
                file: (successFile: (file: File) => void) =>
                  successFile(nested),
              },
            ]);
          }
        },
      }),
    };
    const transfer = {
      files: [] as unknown as FileList,
      items: [{ kind: "file", webkitGetAsEntry: () => directory }],
    };
    const event = new DragEvent("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: transfer });
    const result = oneEvent(el, "lr-files");
    dropzone.dispatchEvent(event);
    await result;

    expect(el.files.map((file) => file.name)).to.deep.equal(["nested.csv"]);
  });
});

// `validators` is a `wa-file-input` parity member. Before 9.0.0 it was declared and read by
// nothing, so a migrating consumer's `.validators = [...]` typechecked, assigned, and silently
// never ran. It now implements the same contract `lr-date-input`/`lr-combobox` do.
describe("lr-file-input custom validators", () => {
  it("runs a function/object-validate validator through every result shape", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;

    el.validators = [() => true];
    expect(el.checkValidity(), "a true result passes").to.be.true;

    el.validators = [() => "Explicit message"];
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal("Explicit message");

    el.validators = [() => false];
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage.length).to.be.greaterThan(0);

    el.validators = [() => ({ typeMismatch: true })];
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.typeMismatch).to.be.true;

    el.validators = [
      () => {
        throw new Error("boom");
      },
    ];
    expect(el.checkValidity(), "a thrown validator fails closed").to.be.false;
    expect(el.validity.customError).to.be.true;

    el.validators = [{ validate: () => "Object-shaped validator message" }];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Object-shaped validator message");

    el.validators = [];
    expect(el.checkValidity(), "clearing the array clears the violation").to.be
      .true;
  });

  it("receives the live files array and keeps the intrinsic required constraint ahead of a passing validator", async () => {
    const el = (await fixture(
      html`<lr-file-input required></lr-file-input>`
    )) as LyraFileInput;
    await el.updateComplete;
    const seen: File[][] = [];
    el.validators = [
      (value) => {
        seen.push(value);
        return true;
      },
    ];

    expect(el.checkValidity(), "an empty required dropzone still fails").to.be
      .false;
    expect(el.validity.valueMissing).to.be.true;

    const file = makeFile("report.csv", "text/csv");
    el.files = [file];
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
    expect(seen.at(-1)?.map((entry) => entry.name)).to.deep.equal([
      "report.csv",
    ]);

    el.validators = [() => "Not that file"];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Not that file");
  });

  it("supports an object checkValidity() validator, mapping invalidKeys and revalidating through observedAttributes", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    let allowed = false;
    el.validators = [
      {
        observedAttributes: ["data-external-flag"],
        checkValidity: () =>
          allowed
            ? { isValid: true, invalidKeys: [], message: "" }
            : {
                isValid: false,
                invalidKeys: [
                  "typeMismatch",
                  "not-a-real-key",
                ] as unknown as Exclude<keyof ValidityState, "valid">[],
                message: "The upload service rejected this file",
              },
      },
    ];
    await el.updateComplete;

    expect(
      el.validity.typeMismatch,
      "validity ran without an explicit checkValidity() call"
    ).to.be.true;
    expect(el.validationMessage).to.equal(
      "The upload service rejected this file"
    );

    allowed = true;
    const priv = el as unknown as { validityRevision: number };
    const revisionBefore = priv.validityRevision;
    el.setAttribute("data-external-flag", "go");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      priv.validityRevision,
      "the MutationObserver-driven revalidation ran"
    ).to.be.greaterThan(revisionBefore);
    expect(
      el.validity.typeMismatch,
      "revalidated without an explicit checkValidity() call"
    ).to.be.false;
  });

  it("falls back through checkValidity()'s own message to the validator's static or function message, and synthesizes customError when invalidKeys maps to nothing", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;

    el.validators = [
      {
        checkValidity: () => ({ isValid: false, invalidKeys: [], message: "" }),
        message: "Static object message",
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(
      el.validity.customError,
      "no mapped invalidKeys synthesizes customError"
    ).to.be.true;
    expect(el.validationMessage).to.equal("Static object message");

    el.validators = [
      {
        checkValidity: () => ({ isValid: false, invalidKeys: [], message: "" }),
        message: () => "Function-derived object message",
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Function-derived object message");

    el.validators = [
      {
        checkValidity: () => ({
          isValid: false,
          invalidKeys: ["customError"] as unknown as Exclude<
            keyof ValidityState,
            "valid"
          >[],
          message: "",
        }),
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(
      el.validationMessage.length,
      "falls back to the localized default"
    ).to.be.greaterThan(0);
  });

  it("localizes the generic validator failure message through a .strings override", async () => {
    const el = (await fixture(html`
      <lr-file-input
        .strings=${{ valueInvalid: "Fichier refusé." }}
      ></lr-file-input>
    `)) as LyraFileInput;
    el.validators = [() => false];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Fichier refusé.");
  });

  it("ignores a validator whose observedAttributes getter throws, and disconnects an observer whose observe() throws", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.validators = [
      {
        get observedAttributes(): string[] {
          throw new Error("boom");
        },
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: "" }),
      },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;

    const originalObserve = MutationObserver.prototype.observe;
    const originalDisconnect = MutationObserver.prototype.disconnect;
    let disconnectCalls = 0;
    MutationObserver.prototype.observe = function () {
      throw new Error("forced failure for coverage");
    };
    MutationObserver.prototype.disconnect = function (...args: []) {
      disconnectCalls += 1;
      return originalDisconnect.apply(this, args);
    };
    try {
      el.validators = [
        {
          observedAttributes: ["data-flag"],
          checkValidity: () => ({
            isValid: true,
            invalidKeys: [],
            message: "",
          }),
        },
      ];
      await el.updateComplete;
    } finally {
      MutationObserver.prototype.observe = originalObserve;
      MutationObserver.prototype.disconnect = originalDisconnect;
    }
    expect(
      disconnectCalls,
      "a failed observe() triggers a disconnect() cleanup"
    ).to.be.greaterThan(0);
  });

  it("contains hostile validator collections, proxies, observed-attribute lists, and result objects", async () => {
    const el = await fixture<LyraFileInput>(
      html`<lr-file-input></lr-file-input>`
    );
    const hostileCollection = new Proxy<LyraFileInput["validators"]>(
      [() => true],
      {
        get(target, property, receiver) {
          if (property === Symbol.iterator)
            throw new Error("hostile validator collection");
          return Reflect.get(target, property, receiver);
        },
      }
    );
    el.validators = hostileCollection;
    await el.updateComplete;
    expect(
      el.checkValidity(),
      "an unreadable validator collection fails closed"
    ).to.be.false;
    expect(el.validity.customError).to.be.true;

    const hostileValidator = new Proxy(
      {},
      {
        has(): never {
          throw new Error("hostile validator shape");
        },
      }
    ) as LyraFileInput["validators"][number];
    el.validators = [hostileValidator];
    await el.updateComplete;
    expect(el.checkValidity(), "a validator proxy trap fails closed").to.be
      .false;
    expect(el.validity.customError).to.be.true;

    const observedAttributes = new Proxy<string[]>(["data-external-flag"], {
      get(target, property, receiver) {
        if (property === Symbol.iterator)
          throw new Error("hostile observed-attribute list");
        return Reflect.get(target, property, receiver);
      },
    });
    el.validators = [
      {
        observedAttributes,
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: "" }),
      },
    ];
    await el.updateComplete;
    expect(
      el.checkValidity(),
      "observer setup skips an unreadable attribute list"
    ).to.be.true;

    const flags = new Proxy<ValidityStateFlags>(
      { typeMismatch: true },
      {
        ownKeys(): never {
          throw new Error("result must not be enumerated");
        },
      }
    );
    el.validators = [() => flags];
    await el.updateComplete;
    expect(
      el.checkValidity(),
      "known flags are copied through a bounded key vocabulary"
    ).to.be.false;
    expect(el.validity.typeMismatch).to.be.true;

    const unreadableFlags = new Proxy<ValidityStateFlags>(
      { customError: true },
      {
        get(): never {
          throw new Error("hostile result");
        },
      }
    );
    el.validators = [() => unreadableFlags];
    await el.updateComplete;
    expect(el.checkValidity(), "an unreadable result fails closed").to.be.false;
    expect(el.validity.customError).to.be.true;
  });

  it("bars configured validators while disabled, exactly like the intrinsic constraint", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.validators = [() => "Always invalid"];
    expect(el.checkValidity()).to.be.false;

    el.disabled = true;
    await el.updateComplete;
    expect(el.checkValidity(), "a barred control reports no violation at all")
      .to.be.true;

    el.disabled = false;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
  });

  it("stops observing validator attributes once disconnected, and resumes on reconnect", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.validators = [
      {
        observedAttributes: ["data-external-flag"],
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: "" }),
      },
    ];
    await el.updateComplete;
    const priv = el as unknown as {
      validityRevision: number;
      disposeValidatorObserver?: unknown;
    };
    expect(priv.disposeValidatorObserver === undefined).to.equal(false);

    const parent = el.parentElement!;
    el.remove();
    expect(priv.disposeValidatorObserver === undefined).to.equal(true);
    const revisionBefore = priv.validityRevision;
    el.setAttribute("data-external-flag", "go");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(priv.validityRevision, "a detached host observes nothing").to.equal(
      revisionBefore
    );

    parent.append(el);
    await el.updateComplete;
    expect(
      priv.disposeValidatorObserver === undefined,
      "reconnect rebuilds the observer"
    ).to.equal(false);
    el.setAttribute("data-external-flag", "again");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(priv.validityRevision).to.be.greaterThan(revisionBefore);
  });

  it("keeps a setCustomValidity() error and a form reset working alongside validators", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.setCustomValidity("Server said no");
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Server said no");

    el.validators = [() => true];
    expect(
      el.checkValidity(),
      "a passing validator does not clear a custom error"
    ).to.be.false;

    el.setCustomValidity("");
    expect(el.checkValidity()).to.be.true;
  });
});

describe("aria-describedby forwarding", () => {
  it('resolves host description ids onto the inner role="button" dropzone control', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="upload-policy">Files are scanned before upload.</span>
        <lr-file-input aria-describedby="upload-policy"></lr-file-input>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-file-input") as LyraFileInput;
    const description = wrapper.querySelector("#upload-policy")!;
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };

    if (Reflect.has(base, "ariaDescribedByElements")) {
      const ids = (base.ariaDescribedByElements ?? []).map((element) => element);
      expect(ids).to.include(description);
    } else {
      expect(base.getAttribute("aria-describedby")).to.contain("upload-policy");
    }
  });
});

expectStaleAttribute('lr-file-input', 'accessible-label');

function dropRealFolderWith(el: HTMLElement, name: string, children: File[] = []): void {
  let read = false;
  const directory = {
    isDirectory: true,
    isFile: false,
    name,
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        if (read) success([]);
        else {
          read = true;
          success(children.map((child) => ({
            isDirectory: false,
            isFile: true,
            name: child.name,
            file: (ok: (file: File) => void) => ok(child),
          })));
        }
      },
    }),
  };
  const transfer = {
    files: [new File([], name)] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  el.dispatchEvent(event);
}

describe("review remediation", () => {
  const dropzoneOf = (el: LyraFileInput): HTMLElement =>
    el.shadowRoot!.querySelector('[part~="dropzone"]') as HTMLElement;

  it("does not list the pseudo-file a real folder drop puts in dataTransfer.files", async () => {
    const el = (await fixture(html`<lr-file-input multiple></lr-file-input>`)) as LyraFileInput;
    const result = oneEvent(el, "lr-files");
    dropRealFolderWith(dropzoneOf(el), "folder", [makeFile("nested.csv", "text/csv")]);
    const detail = (await result).detail as { files: File[]; rejected: unknown[] };
    expect(detail.files.map((file) => file.name)).to.deep.equal(["nested.csv"]);
    expect(detail.rejected).to.deep.equal([]);
    expect(el.files.map((file) => file.name)).to.deep.equal(["nested.csv"]);
  });

  it("reports a dropped folder only as a rejection while not multiple", async () => {
    const el = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
    const result = oneEvent(el, "lr-files");
    dropRealFolderWith(dropzoneOf(el), "My Folder");
    const detail = (await result).detail as { files: File[]; rejected: Array<{ reason: string }> };
    expect(detail.files).to.deep.equal([]);
    expect(detail.rejected.map((entry) => entry.reason)).to.deep.equal(["directory"]);
    expect(el.files).to.deep.equal([]);
  });

  it("moves keyboard focus to a neighbouring remove button, then the dropzone, when a file is removed", async () => {
    const el = (await fixture(html`
      <lr-file-input multiple .files=${[makeFile("a.csv", "text/csv"), makeFile("b.csv", "text/csv")]}></lr-file-input>
    `)) as LyraFileInput;
    const removeButtons = (): HTMLButtonElement[] =>
      [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="remove-button"]')];
    await focusByKeyboard(removeButtons()[1]!);
    await sendKeys({ press: "Enter" });
    await waitUntil(() => el.shadowRoot!.activeElement === removeButtons()[0]);
    await sendKeys({ press: "Enter" });
    await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part~="file-input"]'));
    expect(el.files).to.deep.equal([]);
  });

  it("re-runs validators and form data only when a different value is assigned", async () => {
    let runs = 0;
    const el = (await fixture(html`<lr-file-input multiple></lr-file-input>`)) as LyraFileInput;
    el.validators = [() => { runs += 1; }];
    const files = [makeFile("a.txt", "text/plain")];
    const mimeTypes = ["text/plain"];
    el.files = files;
    el.allowedMimeTypes = mimeTypes;
    el.forbiddenMimeTypes = mimeTypes;
    await el.updateComplete;
    const before = runs;
    el.files = files;
    el.allowedMimeTypes = mimeTypes;
    el.forbiddenMimeTypes = mimeTypes;
    expect(el.isUpdatePending).to.equal(false);
    expect(runs).to.equal(before);
  });

  it("keeps the dropzone named when the host aria-label is explicitly empty", async () => {
    const el = (await fixture(html`<lr-file-input aria-label=""></lr-file-input>`)) as LyraFileInput;
    expect(el.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute("aria-label")).to.equal(
      "Drop files here or click to browse",
    );
  });
});

describe("lr-file-input without-announcements", () => {
  const zone = (el: LyraFileInput) => el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  /** Drops onto a separate, unflagged input and waits for both of its announcements, so anything
   *  the flagged input queued earlier has had the same chance to land. */
  async function flush(marker: string): Promise<void> {
    const control = await fixture<LyraFileInput>(html`<lr-file-input accept=".png" multiple accepted-message=${`${marker} accepted`}></lr-file-input>`);
    dropWith(zone(control), [makeFile(`${marker}.png`, "image/png"), makeFile(`${marker}-skip.txt`, "text/plain")]);
    await waitUntil(() => sinkTexts("polite").some((text) => text.includes(`${marker} accepted`)), "the control polite announcement lands");
    await waitUntil(() => sinkTexts("assertive").some((text) => text.includes(`${marker}-skip.txt`)), "the control assertive announcement lands");
  }

  it("suppresses both outcome announcements and keeps the detail, value and visible status", async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input without-announcements accept=".png" multiple accepted-message="hushed {count} accepted"></lr-file-input>`);
    expect(el.withoutAnnouncements).to.equal(true);
    const result = oneEvent(el, "lr-files");
    dropWith(zone(el), [makeFile("hushed-ok.png", "image/png"), makeFile("hushed-bad.txt", "text/plain")]);
    const detail = (await result).detail as { files: File[]; rejected: { file: File }[] };
    expect([detail.files.map((f) => f.name), detail.rejected.map((r) => r.file.name)]).to.deep.equal([["hushed-ok.png"], ["hushed-bad.txt"]]);
    expect(el.files.map((f) => f.name)).to.deep.equal(["hushed-ok.png"]);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="rejection"]').length).to.equal(1);
    await flush("hushed-ctl");
    expect(sinkTexts("polite").filter((text) => text.includes("hushed ")).length, "no polite outcome").to.equal(0);
    expect(sinkTexts("assertive").filter((text) => text.includes("hushed-bad")).length, "no assertive outcome").to.equal(0);
  });

  it("keeps the drag instruction, and unset or cleared it announces the outcome", async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input without-announcements accept=".png" .strings=${{ dropzoneReleaseToAdd: "Hushed: release to add." }}></lr-file-input>`);
    dragEnterWith(zone(el), [makeFile("drag.png", "image/png")]);
    await el.updateComplete;
    await waitUntil(() => sinkTexts("polite").includes("Hushed: release to add."), "the drag instruction is announced");
    dragLeave(zone(el));
    const plain = await fixture<LyraFileInput>(html`<lr-file-input accept=".png"></lr-file-input>`);
    expect([plain.withoutAnnouncements, plain.hasAttribute("without-announcements")]).to.deep.equal([false, false]);
    el.withoutAnnouncements = false;
    await el.updateComplete;
    dropWith(zone(el), [makeFile("loud-again.txt", "text/plain")]);
    await waitUntil(() => sinkTexts("assertive").some((text) => text.includes("loud-again.txt")), "clearing the flag restores announcements");
  });
});

describe("relative paths of dropped folder files", () => {
  type FakeEntry = Record<string, unknown>;
  const fileEntry = (file: File): FakeEntry => ({
    isDirectory: false, isFile: true, name: file.name,
    // A browser-like virtual root that the reported path must not depend on.
    fullPath: `/virtual-root/${file.name}`,
    file: (success: (value: File) => void) => success(file),
  });
  const directoryEntry = (name: string, children: FakeEntry[]): FakeEntry => {
    let read = false;
    return {
      isDirectory: true, isFile: false, name,
      createReader: () => ({
        readEntries: (success: (entries: FakeEntry[]) => void) => {
          success(read ? [] : children);
          read = true;
        },
      }),
    };
  };

  it("reports each traversed file's path from the drop root without touching the File or form value", async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-file-input multiple name="upload"></lr-file-input></form>`);
    const el = form.querySelector("lr-file-input") as LyraFileInput;
    const top = makeFile("top.csv", "text/csv");
    const deep = makeFile("deep.csv", "text/csv");
    const sibling = makeFile("other.csv", "text/csv");
    const loose = makeFile("loose.csv", "text/csv");
    const transfer = {
      files: [loose] as unknown as FileList,
      items: [
        { kind: "file", webkitGetAsEntry: () => directoryEntry("photos", [fileEntry(top), directoryEntry("2024", [fileEntry(deep)])]) },
        { kind: "file", webkitGetAsEntry: () => directoryEntry("docs", [fileEntry(sibling)]) },
        { kind: "file", webkitGetAsEntry: () => fileEntry(loose) },
      ],
    };
    const event = new DragEvent("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: transfer });
    const result = oneEvent(el, "lr-files");
    el.shadowRoot!.querySelector<HTMLElement>('[part~="dropzone"]')!.dispatchEvent(event);
    const { detail } = await result;

    const paths = (files: readonly File[]) => files.map((file) => [file.name, el.relativePathOf(file)]);
    expect(paths(detail.files)).to.deep.equal([
      ["loose.csv", ""],
      ["top.csv", "photos/top.csv"],
      ["other.csv", "docs/other.csv"],
      ["deep.csv", "photos/2024/deep.csv"],
    ]);
    expect(paths(el.files)).to.deep.equal(paths(detail.files));
    expect([el.files[3] === deep, deep.name, deep.webkitRelativePath]).to.deep.equal([true, "deep.csv", ""]);
    const submitted = new FormData(form).getAll("upload") as File[];
    expect([submitted.length, submitted.map((file) => file.name).join()]).to.deep.equal([4, "loose.csv,top.csv,other.csv,deep.csv"]);
  });

  it("reports an empty path for a loose file and for a non-File value", async () => {
    const el = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
    const file = makeFile("a.csv", "text/csv");
    expect(el.relativePathOf(file)).to.equal("");
    expect(el.relativePathOf({ name: "fake", webkitRelativePath: "x/fake" } as unknown as File)).to.equal("");
  });

  it("reads the path of a test environment's substitute File and of a File from another realm", async () => {
    const el = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
    // The shape happy-dom and jsdom File objects present: own fields, Object prototype, no brand.
    const substitute = {
      name: "beach.jpg", size: 3, type: "image/jpeg", lastModified: 0, webkitRelativePath: "photos/beach.jpg",
      slice: () => new Blob(), arrayBuffer: async () => new ArrayBuffer(3), stream: () => new Blob().stream(), text: async () => "",
    };
    expect(Object.prototype.toString.call(substitute)).to.equal("[object Object]");
    expect(el.relativePathOf(substitute as unknown as File)).to.equal("photos/beach.jpg");
    expect(el.relativePathOf({ ...substitute, arrayBuffer: undefined, stream: undefined } as unknown as File)).to.equal("");
    expect(el.relativePathOf({ ...substitute, size: "3" } as unknown as File)).to.equal("");
    expect(el.relativePathOf(null as unknown as File)).to.equal("");
    expect(el.relativePathOf("photos/beach.jpg" as unknown as File)).to.equal("");
    const frame = document.createElement("iframe");
    document.body.append(frame);
    try {
      const ForeignFile = (frame.contentWindow as unknown as { File: typeof File }).File;
      const foreign = new ForeignFile(["x"], "foreign.txt");
      Object.defineProperty(foreign, "webkitRelativePath", { value: "dir/foreign.txt" });
      expect(el.relativePathOf(foreign)).to.equal("dir/foreign.txt");
    } finally {
      frame.remove();
    }
    // A substitute never enters the form value: only real files of a recognized realm do.
    el.files = [substitute as unknown as File];
    expect(el.files.length).to.equal(0);
  });
});

it('clears a custom error when the message is missing', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-file-input']>(html`<lr-file-input label="File"></lr-file-input>`);
  el.setCustomValidity('Pick another file');
  expect(el.checkValidity()).to.equal(false);
  el.setCustomValidity(undefined as never);
  expect(el.checkValidity()).to.equal(true);
});
