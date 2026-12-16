import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { adoptedClipboardProbe } from '../../../../test/contracts/adopted-clipboard.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import {
  fixture,
  expect,
  html,
  aTimeout,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import { render } from "lit";
import "../../lr-diff-view.js";
import type { LyraDiffView } from "../../lr-diff-view.js";
import type { LyraDiffOp } from "./diff-line-diff.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { resolveLyraLocale } from "../../../internal/localization-runtime.js";
import { stubClipboard } from '../../../../test/clipboard.js';

expectLocaleFallback('ar', ['diffViewHiddenLines', 'diffViewLabel']);

describe("lr-diff-view", () => {
  it("normalizes unsupported layout attributes and untyped property writes", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        layout="columns"
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.layout).to.equal("unified");
    expect(el.getAttribute("layout")).to.equal("unified");

    el.layout = "split";
    await el.updateComplete;
    (el as unknown as Record<string, unknown>)["layout"] = "columns";
    await el.updateComplete;
    expect(el.layout).to.equal("unified");
    expect(el.getAttribute("layout")).to.equal("unified");
    const hasSide = el.shadowRoot!.querySelector('[part="side"]') !== null;
    expect(hasSide).to.equal(false);
  });

  it("renders the localized size fallback instead of diffing past maxLines", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\nc"}
        .newText=${"a\nb\nd"}
        .maxLines=${2}
        .strings=${{ diffViewTooLarge: "Diff trop grande" }}
      ></lr-diff-view>`
    )) as LyraDiffView;

    expect(
      el.shadowRoot!.querySelector('[part="limit"]')!.textContent
    ).to.equal("Diff trop grande");
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);
  });

  it("renders the English size fallback with no locale registered", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\nc"}
        .newText=${"a\nb\nd"}
        .maxLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;

    expect(
      el.shadowRoot!.querySelector('[part="limit"]')!.textContent
    ).to.equal("Diff is too large to display.");
  });

  it("defaults maxLines to 5000 and leaves ordinary diffs unchanged", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;

    expect(el.maxLines).to.equal(5000);
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(
      0
    );
    expect(el.shadowRoot!.querySelectorAll('[part="line"]')).to.have.length(3);
  });

  it("represents an empty document as zero lines while preserving real trailing newlines", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    try {
      const empty = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${""}
          .newText=${""}
        ></lr-diff-view>`
      )) as LyraDiffView;
      expect(
        empty.shadowRoot!.querySelectorAll('[part="line"]').length
      ).to.equal(0);
      const copied = oneEvent(empty, "lr-copy");
      (
        empty.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      const event = await copied;
      expect(event.detail).to.deep.equal({ ok: true, text: "" });
      expect(Object.isFrozen(event.detail)).to.equal(true);
    } finally {
      restoreClipboard();
    }

    const addition = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${""}
        .newText=${"line"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      addition.shadowRoot!.querySelectorAll('[data-type="remove"]').length
    ).to.equal(0);
    expect(
      addition.shadowRoot!.querySelectorAll('[data-type="add"]').length
    ).to.equal(1);

    const trailing = (await fixture(
      html`<lr-diff-view
        .oldText=${"line"}
        .newText=${"line\n"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const types = [
      ...trailing.shadowRoot!.querySelectorAll('[part="line"]'),
    ].map((line) => line.getAttribute("data-type"));
    expect(types).to.deep.equal(["equal", "add"]);
  });

  it("rejects aggregate character and comparison work beyond the hard resource budget", async () => {
    const long = "x".repeat(500_001);
    const characterLimited = (await fixture(
      html`<lr-diff-view .oldText=${long} .newText=${long}></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      characterLimited.shadowRoot!.querySelectorAll('[part="limit"]').length
    ).to.equal(1);

    const oldText = Array.from(
      { length: 2001 },
      (_, index) => `old-${index}`
    ).join("\n");
    const newText = Array.from(
      { length: 2000 },
      (_, index) => `new-${index}`
    ).join("\n");
    const workLimited = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      workLimited.shadowRoot!.querySelectorAll('[part="limit"]').length
    ).to.equal(1);
    expect(
      workLimited.shadowRoot!.querySelectorAll('[part="line"]').length
    ).to.equal(0);
  });

  it("diffs two long files that differ in one line instead of refusing them", async () => {
    const lines = Array.from({ length: 2500 }, (_, index) => `line-${index}`);
    const edited = lines.slice();
    edited[1200] = "edited";
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${lines.join("\n")}
        .newText=${edited.join("\n")}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const count = (selector: string): number =>
      el.shadowRoot!.querySelectorAll(selector).length;
    expect(count('[part="limit"]')).to.equal(0);
    expect(count('[part="line"]')).to.equal(2501);
    expect(count('[part="line"][data-type="remove"]')).to.equal(1);
    expect(count('[part="line"][data-type="add"]')).to.equal(1);
  });

  it("marks added and removed lines with insertion and deletion semantics", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;
    const line = (type: string): Element =>
      el.shadowRoot!.querySelector(`[part="line"][data-type="${type}"]`)!;
    expect(line("remove").querySelector("del")?.textContent).to.equal("- b");
    expect(line("add").querySelector("ins")?.textContent).to.equal("+ c");
    expect(line("equal").querySelector("ins, del") === null).to.equal(true);
    expect(getComputedStyle(line("add").querySelector("ins")!).textDecorationLine).to.equal("none");
  });

  it("enforces the default ceiling and accepts explicit Infinity as the documented opt-out", async () => {
    const oversized = Array.from(
      { length: 5001 },
      (_, index) => `line-${index}`
    ).join("\n");
    const limited = (await fixture(
      html`<lr-diff-view
        .oldText=${""}
        .newText=${oversized}
        .strings=${{ diffViewTooLarge: "Too large" }}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      limited.shadowRoot!.querySelector('[part="limit"]')!.textContent
    ).to.equal("Too large");

    const unbounded = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\nc"}
        .newText=${"a\nb\nd"}
        .maxLines=${Number.POSITIVE_INFINITY}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      unbounded.shadowRoot!.querySelectorAll('[part="limit"]').length
    ).to.equal(0);
    expect(
      unbounded.shadowRoot!.querySelectorAll('[part="line"]').length
    ).to.be.greaterThan(0);
  });

  it("renders interleaved add/remove/equal lines, not all-removed-then-all-added", async () => {
    const el = (await fixture(html`
      <lr-diff-view
        .oldText=${"a\nb\nc\nd\ne"}
        .newText=${"a\nb\nX\nd\ne"}
      ></lr-diff-view>
    `)) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    expect(types).to.deep.equal([
      "equal",
      "equal",
      "remove",
      "add",
      "equal",
      "equal",
    ]);
  });

  it("renders no copy button by default, one when copyable is set", async () => {
    const plain = (await fixture(
      html`<lr-diff-view .oldText=${"a"} .newText=${"b"}></lr-diff-view>`
    )) as LyraDiffView;
    expect(plain.shadowRoot!.querySelector('[part="copy-button"]') == null).to
      .be.true;
    const withCopy = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(withCopy.shadowRoot!.querySelector('[part="copy-button"]')).to.exist;
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a"} .newText=${"b"}></lr-diff-view>`
    )) as LyraDiffView;
    await expect(el).to.be.accessible();
  });

  it('localizes the copy-button aria-label via this.localize(), not a hardcoded "diff" suffix', async () => {
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
        .strings=${{ copyDiff: "Copier la diff" }}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const button = el.shadowRoot!.querySelector(
      '[part="copy-button"]'
    ) as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).to.equal("Copier la diff");
  });

  it('defaults to English "Copy diff" when no strings override is set', async () => {
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const button = el.shadowRoot!.querySelector(
      '[part="copy-button"]'
    ) as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).to.equal("Copy diff");
  });

  it("keeps the copy button in view while the diff scrolls, in the component font", async () => {
    const rows = Array.from({ length: 60 }, (_, index) => `row ${index}`).join("\n");
    const el = (await fixture(
      html`<lr-diff-view copyable max-height="8rem" .oldText=${""} .newText=${rows}></lr-diff-view>`
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!;
    base.scrollTop = 300;
    await el.updateComplete;
    const baseBox = base.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    expect(buttonBox.top).to.be.at.least(baseBox.top);
    expect(buttonBox.bottom).to.be.at.most(baseBox.bottom);
    expect(getComputedStyle(button).fontFamily).to.equal(getComputedStyle(base).fontFamily);
  });

  it("paints the copy-button hover treatment under a real pointer", async () => {
    const el = await fixture<LyraDiffView>(html`
      <lr-diff-view data-lr-theme-scope
        copyable
        style="--lr-color-brand: rgb(1, 2, 3)"
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>
    `);
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!;
    button.scrollIntoView({ block: "center" });
    const rect = button.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await waitUntil(
        () => getComputedStyle(button).borderColor === "rgb(1, 2, 3)",
        "the diff copy-button hover border never painted"
      );
    } finally {
      await resetMouse();
    }
  });

  it("reports a synchronous clipboard failure without falsely confirming success", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText(): Promise<void> {
        throw new Error("synchronous clipboard failure");
      },
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      let events = 0;
      let errors = 0;
      let failure:
        | { ok: false; text: string; reason: string; error: unknown }
        | undefined;
      el.addEventListener("lr-copy", () => events++);
      el.addEventListener("lr-error", () => errors++);
      el.addEventListener("lr-copy-error", (event) => {
        failure = (event as CustomEvent<typeof failure>).detail;
      });

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Copy failed"
      );

      expect(events).to.equal(0);
      expect(errors).to.equal(1);
      expect(failure).to.include({
        ok: false,
        text: "- a\n+ b",
        reason: "failed",
      });
      expect(Object.isFrozen(failure)).to.equal(true);
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy failed");
    } finally {
      restoreClipboard();
    }
  });

  it("reports an unavailable Clipboard API as unsupported", async () => {
    const restoreClipboard = stubClipboard(navigator, undefined);
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      let reason = "";
      el.addEventListener("lr-copy-error", (event) => {
        reason = (event as CustomEvent<{ reason: string }>).detail.reason;
      });

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(() => reason !== "");

      expect(reason).to.equal("unsupported");
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy failed");
    } finally {
      restoreClipboard();
    }
  });

  it("reports permission rejection as denied and localizes the visible and announced failure", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () =>
        Promise.reject(new DOMException("denied", "NotAllowedError")),
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
          .strings=${{ copyFailed: "Échec de la copie" }}
        ></lr-diff-view>`
      )) as LyraDiffView;
      let reason = "";
      el.addEventListener("lr-copy-error", (event) => {
        reason = (event as CustomEvent<{ reason: string }>).detail.reason;
      });

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Échec de la copie"
      );

      const announcement =
        document.querySelector('[data-lr-live-region="polite"]')?.textContent ??
        "";
      expect(reason).to.equal("denied");
      expect(announcement).to.contain("Échec de la copie");
    } finally {
      restoreClipboard();
    }
  });

  it("waits for clipboard success before entering the copied state", async () => {
    let resolveWrite: (() => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => new Promise<void>((resolve) => (resolveWrite = resolve)),
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const button = el.shadowRoot!.querySelector(
        '[part="copy-button"]'
      ) as HTMLButtonElement;

      button.click();
      await Promise.resolve();
      expect(button.textContent!.trim()).to.equal("Copy");

      resolveWrite?.();
      await waitUntil(() => button.textContent!.trim() === "Copied!");
      expect(button.textContent!.trim()).to.equal("Copied!");
    } finally {
      resolveWrite?.();
      restoreClipboard();
    }
  });

  it("ignores a successful clipboard outcome after the compared text changes", async () => {
    let resolveWrite: (() => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => new Promise<void>((resolve) => (resolveWrite = resolve)),
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const button = el.shadowRoot!.querySelector(
        '[part="copy-button"]'
      ) as HTMLButtonElement;

      button.click();
      el.newText = "new snapshot";
      await el.updateComplete;
      resolveWrite?.();
      await aTimeout(0);

      expect(button.textContent!.trim()).to.equal("Copy");
    } finally {
      resolveWrite?.();
      restoreClipboard();
    }
  });

  it("ignores a rejected clipboard outcome after disconnect", async () => {
    let rejectWrite: ((reason?: unknown) => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () =>
        new Promise<void>((_resolve, reject) => (rejectWrite = reject)),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    let errors = 0;
    el.addEventListener("lr-copy-error", () => errors++);
    try {
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      el.remove();
      rejectWrite?.(new Error("late failure"));
      await aTimeout(0);

      expect(errors).to.equal(0);
      document.body.append(el);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      rejectWrite?.(new Error("cleanup"));
      el.remove();
      restoreClipboard();
    }
  });

  it("uses and cancels the exact adopted owner clipboard and confirmation timer", async () => {
    const probe = adoptedClipboardProbe(1500);
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;

    try {
      probe.frameDocument.body.append(probe.frameDocument.adoptNode(el));
      await el.updateComplete;
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(() => probe.confirmationHandle !== undefined);
      expect(probe.mainWrites).to.equal(0);
      expect(probe.frameWrites).to.deep.equal(["- a\n+ b"]);
      expect(probe.confirmationHandle).to.be.a("number");

      document.body.append(document.adoptNode(el));
      expect(probe.cancelled).to.include(probe.confirmationHandle!);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Copied!"
      );
      probe.confirmationCallback?.();
      await aTimeout(0);
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim(),
        "the retired iframe callback cannot clear the new owner state"
      ).to.equal("Copied!");
    } finally {
      el.remove();
      probe.close();
    }
  });

  it("does not reach ambient clipboard or timers from an ownerless disconnected document", async () => {
    const ownerlessDocument =
      document.implementation.createHTMLDocument("ownerless");
    const mainClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      "clipboard"
    );
    const nativeSetTimeout = window.setTimeout;
    let writes = 0;
    let timers = 0;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: () => {
          writes++;
          return Promise.resolve();
        },
      },
    });
    window.setTimeout = ((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      timers++;
      return nativeSetTimeout(handler, timeout, ...args);
    }) as typeof window.setTimeout;
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const button = el.shadowRoot!.querySelector(
      '[part="copy-button"]'
    ) as HTMLButtonElement;

    try {
      el.remove();
      ownerlessDocument.adoptNode(el);
      button.click();
      await Promise.resolve();
      expect(writes).to.equal(0);
      expect(timers).to.equal(0);

      document.body.append(document.adoptNode(el));
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      el.remove();
      window.setTimeout = nativeSetTimeout;
      if (mainClipboard)
        Object.defineProperty(navigator, "clipboard", mainClipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("clears copy confirmation state across disconnect and reconnect", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    try {
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Copied!"
      );
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copied!");

      el.remove();
      document.body.append(el);
      await el.updateComplete;

      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      restoreClipboard();
    }
  });

  it("clears copied feedback immediately when either source changes", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"old"}
        .newText=${"new"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    try {
      const button = el.shadowRoot!.querySelector(
        '[part="copy-button"]'
      ) as HTMLButtonElement;
      button.click();
      await waitUntil(() => button.textContent!.trim() === "Copied!");
      expect(button.textContent!.trim()).to.equal("Copied!");

      el.newText = "newer";
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy");

      button.click();
      await waitUntil(() => button.textContent!.trim() === "Copied!");
      el.oldText = "older";
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy");
    } finally {
      restoreClipboard();
    }
  });

  it("invalidates a pending copy when copyability or the active limit mode changes", async () => {
    let resolveWrite: (() => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () =>
        new Promise<void>((resolve) => {
          resolveWrite = resolve;
        }),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"old"}
        .newText=${"new"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    try {
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      el.copyable = false;
      await el.updateComplete;
      el.copyable = true;
      await el.updateComplete;
      resolveWrite?.();
      await aTimeout(0);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");

      let resolveSecond: (() => void) | undefined;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: () =>
            new Promise<void>((resolve) => {
              resolveSecond = resolve;
            }),
        },
      });
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      el.maxLines = 0;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(
        1
      );
      el.maxLines = 5000;
      await el.updateComplete;
      resolveSecond?.();
      await aTimeout(0);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      restoreClipboard();
    }
  });

  it("does not recompute the diff when only the copy-confirmation state toggles, only when oldText/newText change", async () => {
    const el = (await fixture(html`
      <lr-diff-view
        copyable
        .oldText=${"a\nb"}
        .newText=${"a\nX"}
      ></lr-diff-view>
    `)) as LyraDiffView;
    await el.updateComplete;
    const opsBefore = (el as unknown as { diffOps: LyraDiffOp[] }).diffOps;

    // Clicking the copy button only flips the `justCopied` @state field -- a render triggered
    // purely by that must reuse the same cached diff array instead of a freshly recomputed one.
    (
      el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect((el as unknown as { diffOps: LyraDiffOp[] }).diffOps).to.equal(
      opsBefore
    );

    // Changing the actual compared text must still produce a fresh diff.
    el.newText = "a\nY";
    await el.updateComplete;
    expect((el as unknown as { diffOps: LyraDiffOp[] }).diffOps).to.not.equal(
      opsBefore
    );
  });
});

describe("layout", () => {
  it("defaults to unified and renders the existing single <pre>", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.layout).to.equal("unified");
    expect(el.shadowRoot!.querySelectorAll('[part="side"]').length).to.equal(0);
  });

  it('renders two [part="side"] columns in split layout with localized labels', async () => {
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${"a\nb"}
        .newText=${"a\nc"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const sides = [...el.shadowRoot!.querySelectorAll('[part="side"]')];
    expect(sides).to.have.lengthOf(2);
    expect(sides[0]!.getAttribute("aria-label")).to.equal("Original");
    expect(sides[1]!.getAttribute("aria-label")).to.equal("Modified");
    expect(sides[0]!.getAttribute("role")).to.equal("region");
    expect(sides[1]!.getAttribute("role")).to.equal("region");
  });

  it("placeholder cells in split layout carry no +/- prefix", async () => {
    // A shared first line followed by a pure addition gives the old side a real placeholder.
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${"a"}
        .newText=${"a\nnew line"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const oldSide = el.shadowRoot!.querySelector(
      '[part="side"][data-side="old"]'
    )!;
    const placeholder = oldSide.querySelector('[data-type="empty"]')!;
    expect(placeholder.textContent!.trim()).to.equal("");
  });

  it("copies the same unified text regardless of layout", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    try {
      const unified = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const split = (await fixture(
        html`<lr-diff-view
          copyable
          layout="split"
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const unifiedCopy = oneEvent(unified, "lr-copy");
      const splitCopy = oneEvent(split, "lr-copy");
      (
        unified.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      (
        split.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      const [unifiedEvent, splitEvent] = await Promise.all([
        unifiedCopy,
        splitCopy,
      ]);
      expect(unifiedEvent.detail.text).to.equal(splitEvent.detail.text);
      expect(unifiedEvent.detail.ok).to.equal(true);
      expect(splitEvent.detail.ok).to.equal(true);
    } finally {
      restoreClipboard();
    }
  });

  it("paints a changed plain-text line through its full horizontal overflow width", async () => {
    const longValue = "unbrokenplainvalue".repeat(80);
    const el = (await fixture(html`
      <lr-diff-view
        style="inline-size: 20rem;"
        .oldText=${"before"}
        .newText=${longValue}
      ></lr-diff-view>
    `)) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const line = el.shadowRoot!.querySelector(
      '[part="line"][data-type="add"]'
    ) as HTMLElement;

    // Auto-visible lines may still have their offscreen intrinsic size after Lit settles.
    line.scrollIntoView({ block: 'center', inline: 'start' });
    const content = line.querySelector('ins')!;
    await waitUntil(
      () => content.checkVisibility({ contentVisibilityAuto: true }),
      'changed line content did not become rendered',
    );

    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.offsetWidth).to.be.at.least(line.scrollWidth);
    expect(getComputedStyle(line).backgroundColor).to.not.equal(
      "rgba(0, 0, 0, 0)"
    );
  });
});

describe("line-ending normalization", () => {
  it("treats CRLF and LF forms of the same content as unchanged", async () => {
    const el = (await fixture(html`
      <lr-diff-view
        .oldText=${"a\r\nb\r\nc"}
        .newText=${"a\nb\nc"}
      ></lr-diff-view>
    `)) as LyraDiffView;
    await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const changed = lines.filter((l) => {
      const t = l.getAttribute("data-type");
      return t === "add" || t === "remove";
    });
    expect(changed.length).to.equal(0);
  });

  it("splits a lone-CR (classic Mac) document into separate lines, not one giant line", async () => {
    const el = (await fixture(html`
      <lr-diff-view .oldText=${"a\rb\rc"} .newText=${"a\rb\rc"}></lr-diff-view>
    `)) as LyraDiffView;
    await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    expect(lines.length).to.equal(3);
  });

  it("emits an lr-copy payload with no stray carriage returns for CRLF input", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    try {
      const el = (await fixture(html`
        <lr-diff-view
          copyable
          .oldText=${"a\r\nb"}
          .newText=${"a\r\nc"}
        ></lr-diff-view>
      `)) as LyraDiffView;
      await el.updateComplete;
      const copied = oneEvent(el, "lr-copy");
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      const event = await copied;
      expect(event.detail.text.includes("\r")).to.equal(false);
      expect(event.detail.ok).to.equal(true);
    } finally {
      restoreClipboard();
    }
  });
});

describe("syntax highlighting", () => {
  it("does not load shiki when language/languages are unset", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a"} .newText=${"b"}></lr-diff-view>`
    )) as LyraDiffView;
    await el.updateComplete;
    // No direct way to assert "no dynamic import happened" without a bundler-level check; this
    // test instead asserts the plain-text rendering path is used (no shiki-generated span classes).
    expect(el.shadowRoot!.querySelector(".shiki") == null).to.be.true;
  });

  it("keeps the plain diff when the optional highlighter cannot be created", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"old"} .newText=${"new"}></lr-diff-view>`
    )) as LyraDiffView;
    const seam = el as unknown as {
      languages: unknown;
      language: string;
      loadHighlighterCore: () => Promise<unknown>;
      highlightedOldLines: string[] | null;
      highlightedNewLines: string[] | null;
    };
    seam.loadHighlighterCore = () => Promise.resolve(null);
    seam.languages = { text: {} };
    seam.language = "text";
    await el.updateComplete;
    await Promise.resolve();

    expect(seam.highlightedOldLines).to.equal(null);
    expect(seam.highlightedNewLines).to.equal(null);
    expect(el.shadowRoot!.textContent).to.include("old");
    expect(el.shadowRoot!.textContent).to.include("new");
  });

  it("drops a superseded highlighter result after newer source text wins", async () => {
    let resolveFirst!: (highlighter: unknown) => void;
    const first = new Promise<unknown>((resolve) => {
      resolveFirst = resolve;
    });
    const freshHighlighter = {
      codeToHtml: (text: string) =>
        `<pre><code><span class="line">fresh:${text}</span></code></pre>`,
    };
    const staleHighlighter = {
      codeToHtml: (text: string) =>
        `<pre><code><span class="line">stale:${text}</span></code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"old"} .newText=${"first"}></lr-diff-view>`
    )) as LyraDiffView;
    const seam = el as unknown as {
      languages: unknown;
      language: string;
      loadHighlighterCore: () => Promise<unknown>;
      highlightedNewLines: string[] | null;
    };
    let loads = 0;
    seam.loadHighlighterCore = () =>
      loads++ === 0 ? first : Promise.resolve(freshHighlighter);
    seam.languages = { text: {} };
    seam.language = "text";
    await el.updateComplete;

    el.newText = "second";
    await el.updateComplete;
    await waitUntil(() => seam.highlightedNewLines?.[0]?.includes("fresh:second") === true);
    resolveFirst(staleHighlighter);
    await Promise.resolve();
    await Promise.resolve();

    expect(seam.highlightedNewLines?.[0]).to.include("fresh:second");
    expect(seam.highlightedNewLines?.[0]).to.not.include("stale:");
  });

  it("falls back to plain text when a grammar throws during tokenization", async () => {
    const el = (await fixture(html`<lr-diff-view></lr-diff-view>`)) as LyraDiffView;
    const tokenize = (
      el as unknown as {
        tokenizeLines(
          highlighter: { codeToHtml(): string },
          text: string,
          language: string
        ): string[] | null;
      }
    ).tokenizeLines.bind(el);

    expect(
      tokenize(
        {
          codeToHtml: () => {
            throw new Error("invalid grammar input");
          },
        },
        "source",
        "text"
      )
    ).to.equal(null);
  });

  it("parses highlighted markup with the adopted owner DOMParser", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow! as Window & typeof globalThis;
    const NativeMainParser = window.DOMParser;
    const NativeFrameParser = frameWindow.DOMParser;
    let mainParsers = 0;
    let frameParsers = 0;
    window.DOMParser = new Proxy(NativeMainParser, {
      construct(target, args, newTarget) {
        mainParsers++;
        return Reflect.construct(target, args, newTarget);
      },
    }) as typeof DOMParser;
    frameWindow.DOMParser = new Proxy(NativeFrameParser, {
      construct(target, args, newTarget) {
        frameParsers++;
        return Reflect.construct(target, args, newTarget);
      },
    }) as typeof DOMParser;
    const el = (await fixture(
      html`<lr-diff-view></lr-diff-view>`
    )) as LyraDiffView;
    const tokenize = (
      el as unknown as {
        tokenizeLines(
          highlighter: { codeToHtml(text: string): string },
          text: string,
          lang: string
        ): string[] | null;
      }
    ).tokenizeLines.bind(el);

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      const lines = tokenize(
        {
          codeToHtml: (text: string) =>
            `<pre><code><span class="line">${text}</span></code></pre>`,
        },
        "owner",
        "text"
      );
      expect(lines).to.deep.equal(["owner"]);
      expect(mainParsers).to.equal(0);
      expect(frameParsers).to.equal(1);
    } finally {
      el.remove();
      window.DOMParser = NativeMainParser;
      frameWindow.DOMParser = NativeFrameParser;
      frame.remove();
    }
  });

  it('tokenized line count equals the plain split("\\n") line count, including a trailing newline', async () => {
    // Uses a fake ShikiHighlighterCore-shaped object (matching lr-code-block's own test pattern
    // for injecting a fake highlighter) rather than the real optional peer.
    const fakeHighlighter = {
      codeToHtml: (text: string) =>
        `<pre class="shiki"><code>${text
          .split("\n")
          .map((line) => `<span class="line">${line}</span>`)
          .join("\n")}</code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\n"}
        .newText=${"a\nb\n"}
        language="text"
      ></lr-diff-view>`
    )) as LyraDiffView;
    (el as unknown as { languages: unknown }).languages = { text: {} };
    (
      el as unknown as { loadHighlighterCore: () => Promise<unknown> }
    ).loadHighlighterCore = () => Promise.resolve(fakeHighlighter);
    await el.updateComplete;
    await waitUntil(
      () =>
        (el as unknown as { highlightedOldLines: string[] | null })
          .highlightedOldLines != null,
      'highlighter result applied'
    );
    const expectedLineCount = "a\nb\n".split("\n").length;
    expect(
      (el as unknown as { highlightedOldLines: string[] | null })
        .highlightedOldLines?.length
    ).to.equal(expectedLineCount);
  });

  it("indexes an add op that follows an equal op into the correct highlightedNewLines entry (regression)", async () => {
    // Regression for a counter bug: a per-op line counter that only advances `newCounter` on
    // `add` ops (treating `equal` as consuming only from the old side) misindexes every `add` that
    // follows an `equal` -- old=['a','b'] new=['a','x','b'] diffs to [equal 'a', add 'x', equal
    // 'b']; `x` is newLines[1], but a counter that never advanced past 0 for the preceding equal
    // would read newLines[0] ('a') instead. Both counters must advance on `equal` independently.
    const fakeHighlighter = {
      codeToHtml: (text: string) =>
        `<pre class="shiki"><code>${text
          .split("\n")
          .map((line) => `<span class="line">HL:${line}</span>`)
          .join("\n")}</code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb"}
        .newText=${"a\nx\nb"}
        language="text"
      ></lr-diff-view>`
    )) as LyraDiffView;
    (el as unknown as { languages: unknown }).languages = { text: {} };
    (
      el as unknown as { loadHighlighterCore: () => Promise<unknown> }
    ).loadHighlighterCore = () => Promise.resolve(fakeHighlighter);
    await el.updateComplete;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector('[part="line"][data-type="add"]')
          ?.textContent?.includes('HL:') === true,
      'highlighted add line rendered'
    );
    const addLine = el.shadowRoot!.querySelector(
      '[part="line"][data-type="add"]'
    )!;
    expect(addLine.textContent!.trim()).to.equal("+ HL:x");
  });

  it("paints a highlighted changed line through its full horizontal overflow width", async () => {
    const longValue = `{"value":"${"highlighted".repeat(160)}"}`;
    const el = (await fixture(html`
      <lr-diff-view
        style="inline-size: 20rem;"
        .oldText=${'{"value":"before"}'}
        .newText=${longValue}
      ></lr-diff-view>
    `)) as LyraDiffView;
    const seam = el as unknown as {
      languages: unknown;
      language: string;
      loadHighlighterCore: () => Promise<unknown>;
    };
    seam.loadHighlighterCore = () =>
      Promise.resolve({
        codeToHtml: (text: string) =>
          `<pre class="shiki"><code>${text
            .split("\n")
            .map(
              (line) =>
                `<span class="line"><span style="color:rgb(1, 2, 3)">${line}</span></span>`
            )
            .join("\n")}</code></pre>`,
      });
    seam.languages = { json: {} };
    seam.language = "json";
    await el.updateComplete;
    await waitUntil(
      () =>
        el.shadowRoot!.querySelector(
          '[part="line"][data-type="add"] span[style]'
        ) != null,
      "Shiki-highlighted diff line never rendered",
      { timeout: 2000 }
    );
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const line = el.shadowRoot!.querySelector(
      '[part="line"][data-type="add"]'
    ) as HTMLElement;

    // Content visibility can leave this offscreen row at its intrinsic placeholder size.
    line.scrollIntoView({ block: 'center', inline: 'start' });
    const content = line.querySelector('ins')!;
    await waitUntil(
      () => content.checkVisibility({ contentVisibilityAuto: true }),
      'highlighted changed line content did not become rendered',
    );

    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.offsetWidth).to.be.at.least(line.scrollWidth);
  });

  it("keeps highlighted line count in lockstep with the diff line count for CRLF input", async () => {
    // Shiki normalizes CRLF internally, so its rendered `.line` count matches the NORMALIZED line
    // count. tokenizeLines must pad/truncate to `splitLines(text).length` (also normalized) -- if
    // it used a raw `split('\n')` it would expect one extra entry per CRLF line and misindex every
    // highlighted line. This fake highlighter mimics shiki's CRLF normalization.
    const fakeHighlighter = {
      codeToHtml: (text: string) =>
        `<pre class="shiki"><code>${text
          .replace(/\r\n|\r/g, "\n")
          .split("\n")
          .map((line) => `<span class="line">HL:${line}</span>`)
          .join("\n")}</code></pre>`,
    };
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\r\nb\r\nc"}
        .newText=${"a\r\nb\r\nc"}
        language="text"
      ></lr-diff-view>`
    )) as LyraDiffView;
    (el as unknown as { languages: unknown }).languages = { text: {} };
    (
      el as unknown as { loadHighlighterCore: () => Promise<unknown> }
    ).loadHighlighterCore = () => Promise.resolve(fakeHighlighter);
    await el.updateComplete;
    await waitUntil(
      () =>
        (el as unknown as { highlightedOldLines: string[] | null })
          .highlightedOldLines != null,
      'highlighter result applied'
    );
    await el.updateComplete;
    const diffLineCount =
      el.shadowRoot!.querySelectorAll('[part="line"]').length;
    const highlighted = (
      el as unknown as { highlightedOldLines: string[] | null }
    ).highlightedOldLines;
    expect(highlighted?.length).to.equal(diffLineCount);
  });
});

describe("contextLines", () => {
  const old8 = ["a", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "z"].join(
    "\n"
  );
  const new8 = ["A", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "Z"].join(
    "\n"
  );

  it("does not fold anything when contextLines is unset, regardless of run length", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${old8} .newText=${new8}></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
      .true;
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(
      10
    );
  });

  for (const contextLines of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    it(`treats contextLines=${String(
      contextLines
    )} as unset instead of enabling zero-context folding`, async () => {
      const el = (await fixture(
        html`<lr-diff-view
          .oldText=${old8}
          .newText=${new8}
          .contextLines=${contextLines}
        ></lr-diff-view>`
      )) as LyraDiffView;
      expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
        .true;
      expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(
        10
      );
    });
  }

  it("locale-formats the hidden-line count before interpolating it into the localized message", async () => {
    const oldText = [
      "a",
      ...Array.from({ length: 1236 }, (_, index) => `same-${index}`),
      "z",
    ].join("\n");
    const newText = [
      "A",
      ...Array.from({ length: 1236 }, (_, index) => `same-${index}`),
      "Z",
    ].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        lang="ar"
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${1}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const expected = new Intl.NumberFormat(resolveLyraLocale(el)).format(1234);
    expect(
      el.shadowRoot!.querySelector('[data-type="fold"]')!.textContent
    ).to.contain(expected);
  });

  it("folds a middle run of unchanged lines beyond contextLines on each side, unified layout", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${old8}
        .newText=${new8}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    // remove A, add A, ctx1, ctx2, [fold], ctx5, ctx6, remove z, add Z
    expect(types).to.deep.equal([
      "remove",
      "add",
      "equal",
      "equal",
      "fold",
      "equal",
      "equal",
      "remove",
      "add",
    ]);
    const fold = lines.find((l) => l.getAttribute("data-type") === "fold")!;
    expect(fold.textContent!.trim()).to.equal("2 unchanged lines");
  });

  it("folds a leading run down to the last contextLines lines before the first change", async () => {
    const oldText = ["x1", "x2", "x3", "x4", "x5", "a"].join("\n");
    const newText = ["x1", "x2", "x3", "x4", "x5", "A"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    expect(types).to.deep.equal(["fold", "equal", "equal", "remove", "add"]);
    expect(lines[0]!.textContent!.trim()).to.equal("3 unchanged lines");
  });

  it("folds a trailing run down to the first contextLines lines after the last change", async () => {
    const oldText = ["a", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const newText = ["A", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    expect(types).to.deep.equal(["remove", "add", "equal", "equal", "fold"]);
    expect(lines[lines.length - 1]!.textContent!.trim()).to.equal(
      "3 unchanged lines"
    );
  });

  it("renders a trailing fold marker in both split columns", async () => {
    const oldText = ["a", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const newText = ["A", "y1", "y2", "y3", "y4", "y5"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;

    for (const side of ["old", "new"]) {
      const lines = [
        ...el.shadowRoot!.querySelectorAll(
          `[part="side"][data-side="${side}"] [part="line"]`
        ),
      ];
      expect(lines[lines.length - 1]!.getAttribute("data-type")).to.equal(
        "fold"
      );
      expect(lines[lines.length - 1]!.textContent!.trim()).to.equal(
        "3 unchanged lines"
      );
    }
  });

  it("does not fold a run no longer than 2x contextLines", async () => {
    const oldText = ["a", "ctx1", "ctx2", "ctx3", "ctx4", "z"].join("\n");
    const newText = ["A", "ctx1", "ctx2", "ctx3", "ctx4", "Z"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
      .true;
  });

  it("uses singular localized text for exactly one hidden line", async () => {
    const oldText = ["a", "ctx1", "ctx2", "ctx3", "z"].join("\n");
    const newText = ["A", "ctx1", "ctx2", "ctx3", "Z"].join("\n");
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
        .contextLines=${1}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const fold = el.shadowRoot!.querySelector('[data-type="fold"]')!;
    expect(fold.textContent!.trim()).to.equal("1 unchanged line");
  });

  it("folds equivalently in split layout, one fold marker per side at the same position", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${old8}
        .newText=${new8}
        .contextLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const oldSide = el.shadowRoot!.querySelector(
      '[part="side"][data-side="old"]'
    )!;
    const newSide = el.shadowRoot!.querySelector(
      '[part="side"][data-side="new"]'
    )!;
    expect(oldSide.querySelectorAll('[data-type="fold"]')).to.have.lengthOf(1);
    expect(newSide.querySelectorAll('[data-type="fold"]')).to.have.lengthOf(1);
    expect(
      oldSide.querySelector('[data-type="fold"]')!.textContent!.trim()
    ).to.equal("2 unchanged lines");
  });

  it("does not fold when oldText and newText are identical (nothing to give context around)", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${old8}
        .newText=${old8}
        .contextLines=${1}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.shadowRoot!.querySelector('[data-type="fold"]') == null).to.be
      .true;
  });
});

describe("RTL / bidi isolation", () => {
  const old8 = ["a", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "z"].join(
    "\n"
  );
  const new8 = ["A", "ctx1", "ctx2", "ctx3", "ctx4", "ctx5", "ctx6", "Z"].join(
    "\n"
  );

  it("locks a code line to ltr under an RTL ancestor, but leaves the localized fold marker following ambient direction", async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-diff-view
          .oldText=${old8}
          .newText=${new8}
          .contextLines=${2}
        ></lr-diff-view>
      </div>
    `);
    const el = wrapper.querySelector("lr-diff-view") as LyraDiffView;
    await el.updateComplete;

    const codeLine = el.shadowRoot!.querySelector(
      '[part="line"][data-type="equal"]'
    ) as HTMLElement;
    expect(getComputedStyle(codeLine).direction).to.equal("ltr");

    const foldLine = el.shadowRoot!.querySelector(
      '[part="line"][data-type="fold"]'
    ) as HTMLElement;
    expect(getComputedStyle(foldLine).direction).to.equal("rtl");
  });
});

describe("back-compat", () => {
  it("default (unified, no language) output is byte-identical to today", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')].map(
      (l) => l.textContent
    );
    // Today's actual (pre-existing, unchanged) template literally concatenates `${marker} ${text}`
    // -- for an `equal` op the marker itself is already a space, so the rendered prefix is two
    // spaces (`"  a"`), not one. Assert the actual output so this proves the default unified path
    // is untouched by the split/highlighting behavior below.
    expect(lines).to.deep.equal(["  a", "- b", "+ c"]);
  });
});

it('contains hostile non-string text and language descriptors without rejecting its update', async () => {
  const hostileText = new Proxy({}, {
    get() {
      throw new Error('text must not be read');
    },
  });
  const hostileLanguages = new Proxy({}, {
    get() {
      throw new Error('language map must not be read');
    },
  });
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    oldText: unknown;
    languages: unknown;
    language: unknown;
    loadHighlighterCore: () => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = () => {
    loads += 1;
    return Promise.resolve(null);
  };

  seam.oldText = hostileText;
  seam.languages = hostileLanguages;
  seam.language = 'text';
  let rejected = false;
  try {
    await el.updateComplete;
  } catch {
    rejected = true;
  }

  expect(rejected).to.equal(false);
  expect(el.shadowRoot!.textContent).to.contain('+ new');
  expect(loads).to.equal(0);
});

it('contains an optional highlighter-loader rejection and retains the plain diff', async () => {
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: unknown;
    loadHighlighterCore: () => Promise<unknown>;
  };
  seam.loadHighlighterCore = () => Promise.reject(new Error('optional loader failed'));
  seam.languages = { text: {} };
  seam.language = 'text';
  await el.updateComplete;
  await aTimeout(0);

  expect(el.shadowRoot!.textContent).to.contain('old');
  expect(el.shadowRoot!.textContent).to.contain('new');
});

it('bounds language descriptor projection before an enumerable hostile tail', async () => {
  const languageMap = Object.create(null) as Record<string, unknown>;
  languageMap['text'] = {};
  for (let index = 0; index < 30_000; index += 1) languageMap[`tail-${index}`] = {};
  languageMap['unreachable-tail'] = {};
  let descriptorReads = 0;
  let objectKeysCalls = 0;
  const originalDescriptor = Object.getOwnPropertyDescriptor;
  const originalKeys = Object.keys;
  Object.getOwnPropertyDescriptor = function <T>(value: T, key: PropertyKey) {
    if ((value as unknown) === languageMap) descriptorReads += 1;
    return originalDescriptor(value, key);
  };
  Object.keys = ((value: object): string[] => {
    if (value === languageMap) {
      objectKeysCalls += 1;
      throw new Error('language projection must not use Object.keys');
    }
    return originalKeys(value);
  }) as typeof Object.keys;
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: unknown;
    loadHighlighterCore: () => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = () => {
    loads += 1;
    return Promise.resolve(null);
  };

  try {
    seam.languages = languageMap;
    seam.language = 'text';
    await el.updateComplete;
    await aTimeout(0);
  } finally {
    Object.getOwnPropertyDescriptor = originalDescriptor;
    Object.keys = originalKeys;
  }

  expect(loads).to.equal(1);
  expect(objectKeysCalls).to.equal(0);
  expect(descriptorReads <= 10_000).to.equal(true);
});

it('retains a later language descriptor after a hostile proxy descriptor trap', async () => {
  let descriptorTrapReads = 0;
  const languages = new Proxy(
    {},
    {
      ownKeys: () => ['unsafe', 'text'],
      getOwnPropertyDescriptor(_target, key) {
        if (key === 'unsafe') {
          descriptorTrapReads += 1;
          throw new Error('unsafe language descriptor must not discard text');
        }
        return key === 'text'
          ? { value: {}, enumerable: true, configurable: true }
          : undefined;
      },
    },
  );
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: string;
    loadHighlighterCore: (value: Record<string, unknown>) => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = (value) => {
    loads += 1;
    expect(Object.hasOwn(value, 'text')).to.equal(true);
    return Promise.resolve(null);
  };
  seam.languages = languages;
  seam.language = 'text';
  let rejected = false;
  try {
    await el.updateComplete;
    await aTimeout(0);
  } catch {
    rejected = true;
  }

  expect(rejected).to.equal(false);
  expect(descriptorTrapReads).to.equal(1);
  expect(loads).to.equal(1);
});

it('does not let non-enumerable grammar names consume an admitted language slot', async () => {
  const languages = Object.create(null) as Record<string, unknown>;
  for (let index = 0; index < 5000; index += 1) {
    Object.defineProperty(languages, `hidden-${index}`, {
      value: {},
      enumerable: false,
      configurable: true,
    });
  }
  languages['text'] = {};
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: string;
    loadHighlighterCore: (value: Record<string, unknown>) => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = (value) => {
    loads += 1;
    expect(Object.hasOwn(value, 'text')).to.equal(true);
    expect(Object.hasOwn(value, 'hidden-0')).to.equal(false);
    return Promise.resolve(null);
  };
  seam.languages = languages;
  seam.language = 'text';
  await el.updateComplete;
  await aTimeout(0);

  expect(loads).to.equal(1);
});

describe('maxHeight', () => {
  it('applies no maximum block size by default, unchanged from before maxHeight existed', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).maxBlockSize).to.equal('none');
  });

  it('respects max-height by setting the scoped custom property on the base part', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    el.maxHeight = '10rem';
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('10rem');
  });

  it('rejects declaration-breaking maxHeight values but accepts a var() passthrough', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    el.maxHeight = '10rem;position:fixed';
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.position).to.equal('');
    expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('');

    el.maxHeight = 'var(--viewer-height)';
    await el.updateComplete;
    expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('var(--viewer-height)');
  });

  it('caps the rendered block size once maxHeight is set, scrolling internally instead of growing the page', async () => {
    const manyLines = Array.from({ length: 200 }, (_, index) => `line-${index}`).join('\n');
    const el = (await fixture(
      html`<lr-diff-view .oldText=${manyLines} .newText=${`${manyLines}\nline-200`}></lr-diff-view>`,
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const unclamped = base.getBoundingClientRect().height;

    el.maxHeight = '120px';
    await el.updateComplete;
    expect(getComputedStyle(base).maxBlockSize).to.equal('120px');
    expect(base.getBoundingClientRect().height).to.be.at.most(120);
    expect(base.getBoundingClientRect().height).to.be.lessThan(unclamped);
  });
});

/** Shrinks `DocumentAnchorTarget`'s retry loop so a permanently-unresolvable `scrollToAnchor()`
 *  call resolves in milliseconds instead of waiting out the real 5s default timeout. */
function shrinkAnchorRetry(el: LyraDiffView): void {
  (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
  (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
}

describe('search and scrollToAnchor', () => {
  const oldText = ['a', 'b', 'c', 'd', 'e'].join('\n');
  const newText = ['a', 'b', 'X', 'd', 'e'].join('\n');

  it('exposes the viewer-family search/scrollToAnchor surface as functions', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(typeof el.search).to.equal('function');
    expect(typeof el.searchNext).to.equal('function');
    expect(typeof el.searchPrevious).to.equal('function');
    expect(typeof el.clearSearch).to.equal('function');
    expect(typeof el.scrollToAnchor).to.equal('function');
    expect(el.anchorKinds).to.deep.equal(['line-range']);
  });

  it('search() resolves a match count and reports query/matchCount/matchCountExact/activeIndex', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    const listener = oneEvent(el, 'lr-search-change');
    const count = await el.search('e');
    expect(count).to.equal(1);
    const event = await listener;
    expect(event.detail).to.deep.equal({
      query: 'e',
      matchCount: 1,
      matchCountExact: true,
      activeIndex: 0,
    });
  });

  it('an empty/whitespace query behaves like clearSearch and resolves 0', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('e');
    expect(await el.search('   ')).to.equal(0);
  });

  it('searchNext()/searchPrevious() wrap around the match list and resolve false with no matches', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${'a\nb'} .newText=${'a\nb'}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(await el.searchNext()).to.equal(false);
    expect(await el.searchPrevious()).to.equal(false);

    await el.search('a');
    // 'a' matches only the first line -- one match, so next/previous both stay put but still
    // report movement (matching the shared contract: `true` unless there are zero matches).
    expect(await el.searchNext()).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-active-match]')!.textContent!.trim()).to.equal('a');
    expect(await el.searchPrevious()).to.equal(true);
  });

  it('clearSearch() clears matches/query and emits a zero-count lr-search-change', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('e');
    const listener = oneEvent(el, 'lr-search-change');
    el.clearSearch();
    const event = await listener;
    expect(event.detail).to.deep.equal({
      query: '',
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    });
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
  });

  it('resets search state and emits one lr-search-change when the compared text changes', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('e');
    let deliveries = 0;
    el.addEventListener('lr-search-change', () => deliveries++);
    el.newText = 'completely different';
    await el.updateComplete;
    expect(deliveries).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
  });

  it('scrolls to a line-range anchor inside its own scroller without moving page ancestors', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText} max-height="40px"></lr-diff-view>`,
    )) as LyraDiffView;
    const target = el.shadowRoot!.querySelector('[data-op-index="4"]') as HTMLElement;
    let plainScroll = false;
    target.scrollIntoView = (() => {
      plainScroll = true;
    }) as HTMLElement['scrollIntoView'];
    const listener = oneEvent(el, 'lr-anchor-result');
    const found = await el.scrollToAnchor({ kind: 'line-range', start: 4 });
    expect(found).to.equal(true);
    expect(plainScroll).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.scrollTop).to.be.greaterThan(0);
    expect((await listener).detail).to.deep.equal({ found: true });
  });

  it('makes a capped, overflowing body a named keyboard tab stop', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText} max-height="40px"></lr-diff-view>`,
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'overflowing base is focusable');
    expect(base.getAttribute('role')).to.equal('region');
    expect(base.getAttribute('aria-label')).to.equal('Diff');
    el.strings = { diffViewLabel: 'Inspection' };
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Inspection');
    el.setAttribute('aria-label', 'Details');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Details');
    const parent = el.parentElement!;
    el.remove();
    el.requestUpdate();
    await el.updateComplete;
    expect(base.hasAttribute('tabindex')).to.equal(false);
    parent.append(el);
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'region not re-armed after reconnect');
    expect(base.getAttribute('aria-label')).to.equal('Details');
    const roomy = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(roomy.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('tabindex')).to.equal(false);
  });

  it('does not jump again when a parent template re-commits the same anchor object', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const anchor = { kind: 'line-range', start: 4 } as const;
      const template = () =>
        html`<lr-diff-view .oldText=${oldText} .newText=${newText} .anchor=${anchor}></lr-diff-view>`;
      render(template(), host);
      const el = host.querySelector('lr-diff-view') as LyraDiffView;
      let results = 0;
      el.addEventListener('lr-anchor-result', () => (results += 1));
      await waitUntil(() => results === 1);
      render(template(), host);
      await el.updateComplete;
      // wait-reason: negative assertion, an identical re-render must not emit a second lr-anchor-result
      await aTimeout(50);
      expect(results).to.equal(1);
    } finally {
      host.remove();
    }
  });

  it('reports a definite not-found result for an out-of-range line-range anchor', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    shrinkAnchorRetry(el);
    const listener = oneEvent(el, 'lr-anchor-result');
    expect(await el.scrollToAnchor({ kind: 'line-range', start: 999 })).to.equal(false);
    expect((await listener).detail).to.deep.equal({ found: false });
  });

  it('auto-expands a contextLines fold hiding the scrollToAnchor target instead of leaving it stranded', async () => {
    const bigOld = ['a', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'z'].join('\n');
    const bigNew = ['A', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'Z'].join('\n');
    const el = (await fixture(
      html`<lr-diff-view .oldText=${bigOld} .newText=${bigNew} .contextLines=${2}></lr-diff-view>`,
    )) as LyraDiffView;
    // A middle op index that is folded away behind the marker by default.
    const hiddenIndex = 20;
    expect(el.shadowRoot!.querySelector(`[data-op-index="${hiddenIndex}"]`) === null).to.be.true;

    const found = await el.scrollToAnchor({ kind: 'line-range', start: hiddenIndex });
    expect(found).to.equal(true);
    expect(el.shadowRoot!.querySelector(`[data-op-index="${hiddenIndex}"]`)).to.exist;
  });

  it('auto-expands a contextLines fold hiding an active search match while navigating', async () => {
    const bigOld = ['a', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'z'].join('\n');
    const bigNew = ['A', ...Array.from({ length: 40 }, (_, i) => `same-${i}`), 'Z'].join('\n');
    const el = (await fixture(
      html`<lr-diff-view .oldText=${bigOld} .newText=${bigNew} .contextLines=${2}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.search('same-20');
    expect(el.shadowRoot!.querySelector('[data-active-match]')).to.exist;
    expect(el.shadowRoot!.querySelector('[data-active-match]')!.textContent!.trim()).to.equal(
      'same-20',
    );
  });
});

describe('highlights', () => {
  const oldText = ['a', 'b', 'c'].join('\n');
  const newText = ['a', 'b', 'c'].join('\n');

  it('leaves rendering unaffected when highlights/activeHighlightId are left unset', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    expect(el.highlights).to.deep.equal([]);
    expect(el.activeHighlightId).to.equal(null);
    expect(el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[data-highlight]').length).to.equal(0);
  });

  it('is accessible with a highlighted, active, and search-matched line', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 1 }, tone: 'warning' }];
    el.activeHighlightId = 'h1';
    await el.search('c');
    await expect(el).to.be.accessible();
  });

  it('paints a line-range highlight with data-highlight and emits lr-highlight-activate on click', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [
      { id: 'h1', anchor: { kind: 'line-range', start: 1 }, tone: 'warning' },
    ];
    await el.updateComplete;
    const line = el.shadowRoot!.querySelector('[data-op-index="1"]') as HTMLElement;
    expect(line.getAttribute('data-highlight')).to.equal('warning');
    const action = line.querySelector('[part="line-highlight-action"]') as HTMLButtonElement;
    expect(action).to.exist;
    const listener = oneEvent(el, 'lr-highlight-activate');
    action.click();
    const event = (await listener) as CustomEvent<{ highlightId: string }>;
    expect(event.detail.highlightId).to.equal('h1');
  });

  it('paints every op a multi-line highlight range covers, with the action button on the first', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [
      { id: 'h1', anchor: { kind: 'line-range', start: 0, end: 2 }, tone: 'danger' },
    ];
    await el.updateComplete;
    const highlighted = [
      ...el.shadowRoot!.querySelectorAll('[data-highlight="danger"]'),
    ];
    expect(highlighted.length).to.equal(3);
    const actions = el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]');
    expect(actions.length).to.equal(1);
  });

  it('marks the highlight matching activeHighlightId with data-active-highlight', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 1 } }];
    el.activeHighlightId = 'h1';
    await el.updateComplete;
    const line = el.shadowRoot!.querySelector('[data-op-index="1"]') as HTMLElement;
    expect(line.hasAttribute('data-active-highlight')).to.equal(true);
  });

  it('drops a highlight whose anchor is missing or the wrong kind without losing the diff', async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${oldText} .newText=${newText}></lr-diff-view>`,
    )) as LyraDiffView;
    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraDiffView['highlights'];
    await el.updateComplete;
    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(3);
  });
});

describe('-bg custom properties and their deprecated -background aliases', () => {
  const oldText = ['a', 'ctx1', 'ctx2', 'ctx3', 'ctx4', 'ctx5', 'ctx6', 'z'].join('\n');
  const newText = ['A', 'ctx1', 'ctx2', 'ctx3', 'ctx4', 'ctx5', 'ctx6', 'Z'].join('\n');
  const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
  const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
  const kinds = ['add', 'remove', 'fold'] as const;

  const declarations = (suffix: 'bg' | 'background', offset: number): string =>
    [
      ...kinds.map((kind, index) => `--lr-diff-view-${kind}-${suffix}: ${colorFor(index + offset)};`),
      ...tones.map((tone, index) => `--lr-diff-view-highlight-${tone}-${suffix}: ${colorFor(index + 10 + offset)};`),
    ].join(' ');

  const paints = async (style: string): Promise<Record<string, string>> => {
    const el = (await fixture(
      html`<lr-diff-view style=${style} .oldText=${oldText} .newText=${newText} .contextLines=${1}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.updateComplete;
    const root = el.shadowRoot!;
    const background = (selector: string): string =>
      getComputedStyle(root.querySelector(selector) as HTMLElement).backgroundColor;
    const result: Record<string, string> = {
      add: background('[part="line"][data-type="add"]'),
      remove: background('[part="line"][data-type="remove"]'),
      fold: background('[part="line"][data-type="fold"]'),
    };
    for (const tone of tones) {
      el.highlights = [{ id: tone, anchor: { kind: 'line-range', start: 0 }, tone }];
      await el.updateComplete;
      result[tone] = background(`[part="line"][data-highlight="${tone}"]`);
    }
    return result;
  };

  const expected = (offset: number): Record<string, string> => ({
    ...Object.fromEntries(kinds.map((kind, index) => [kind, colorFor(index + offset)])),
    ...Object.fromEntries(tones.map((tone, index) => [tone, colorFor(index + 10 + offset)])),
  });

  it('paints every line and highlight tone from the canonical -bg properties', async () => {
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('ignores the retired -background spellings while retaining the canonical paint baseline', async () => {
    expect(await paints(declarations('background', 50))).to.deep.equal(await paints(''));
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('lets the canonical -bg property win when both spellings are set', async () => {
    expect(await paints(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.deep.equal(expected(0));
  });
});

it('recomputes an active search when its inherited locale changes', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div lang="en"><lr-diff-view .strings=${{ viewerSearchNoMatches: 'No matching lines', diffViewLabel: 'Changes' }} .newText=${'I'}></lr-diff-view></div>`);
  const el = wrapper.querySelector('lr-diff-view') as LyraDiffView;
  await el.updateComplete;
  expect(await el.search('i')).to.equal(1);
  const changes: number[] = [];
  el.addEventListener('lr-search-change', (event) => changes.push(event.detail.matchCount));
  wrapper.lang = 'tr';
  await waitUntil(() => changes.includes(0));
  expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
});

it('contains a synchronous optional highlighter failure and retains the plain diff', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'before'} .newText=${'after'}></lr-diff-view>`);
  const loader = el as unknown as { loadHighlighterCore: () => Promise<never> };
  loader.loadHighlighterCore = (): never => { throw new Error('loader unavailable'); };
  el.languages = { text: { name: 'text', scopeName: 'source.text', patterns: [] } };
  el.language = 'text';
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain('- before');
  expect(el.shadowRoot!.textContent).to.contain('+ after');
});

it('removes the copied confirmation after its real timeout while retaining the copy action', async () => {
  const restore = stubClipboard(navigator, { writeText: async () => {} });
  try {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable .newText=${'after'}></lr-diff-view>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    const copied = oneEvent(el, 'lr-copy');
    button.click();
    await copied;
    await el.updateComplete;
    expect(button.textContent).to.contain('Copied');
    await waitUntil(() => !button.textContent?.includes('Copied'), 'confirmation expires', { timeout: 2500 });
    expect(button.textContent).to.contain('Copy');
  } finally {
    restore();
  }
});

it('retains a plain diff when language name discovery throws', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .newText=${'visible'} language="text"></lr-diff-view>`);
  const languages = new Proxy({}, {
    ownKeys(): never { throw new Error('grammar names unavailable'); },
  });
  el.languages = languages;
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain('+ visible');
});

it('does not search diff operations rejected by the render ceiling', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .maxLines=${20_000} .newText=${Array(10_001).fill('hit').join('\n')}></lr-diff-view>`);
  let detail: { matchCount: number; matchCountExact: boolean } | undefined;
  el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
  expect(await el.search('hit')).to.equal(0);
  expect(detail?.matchCount).to.equal(0);
  expect(detail?.matchCountExact).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);
  expect(Boolean(el.shadowRoot!.querySelector('[part="limit"]'))).to.equal(true);
});

let lazyDiffFailureRun = 0;
it('keeps a readable diff after a public lazy grammar rejects and highlights a supported replacement', async function () {
  this.timeout(20000);
  const name = `diff-recovery-${++lazyDiffFailureRun}`;
  const unavailable = `${name}-unavailable`;
  const grammar = { name, scopeName: `source.${name}`, patterns: [{ match: 'new', name: 'keyword.control' }] };
  let calls = 0;
  const warningKey = 'lyra-shiki-lazy-language-source-failed';
  const warningSet = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  const wasIssued = warningSet?.has(warningKey) ?? false;
  warningSet?.delete(warningKey);
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => {
    if (String(args[0]).includes('could not load a lazy `languages` grammar loader')) warnings.push(String(args[0]));
    else originalWarn(...args);
  };
  try {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view
      .oldText=${'old'} .newText=${'new'} .language=${unavailable}
      .languages=${{ [name]: grammar }}
      .languageLoaders=${{ [unavailable]: () => { calls++; return Promise.reject(new Error('grammar unavailable')); } }}
    ></lr-diff-view>`);
    await waitUntil(() => warnings.length === 1, 'the real lazy grammar failure completed', { timeout: 8000 });
    await el.updateComplete;
    expect(calls).to.equal(1);
    const removed = el.shadowRoot!.querySelector('[part="line"][data-type="remove"]')!;
    const added = el.shadowRoot!.querySelector('[part="line"][data-type="add"]')!;
    expect(removed.textContent).to.include('old');
    expect(added.textContent).to.include('new');
    expect(added.querySelectorAll('span[style]').length).to.equal(0);
    el.language = name;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="line"][data-type="add"] span[style]') !== null,
      'the supported replacement grammar paints the actual changed line', { timeout: 8000 });
    expect(el.shadowRoot!.querySelector('[part="line"][data-type="add"]')!.textContent).to.include('new');
    expect(calls).to.equal(1);
    expect(warnings.length).to.equal(1);
  } finally {
    console.warn = originalWarn;
    const currentWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
    if (wasIssued) currentWarnings?.add(warningKey);
    else currentWarnings?.delete(warningKey);
  }
});

it('reports an inexact search when admitted Unicode text exceeds the folding work budget, then recovers', async () => {
  const text = '\u0130'.repeat(800_001);
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .newText=${text}></lr-diff-view>`);
  let detail: { matchCount: number; matchCountExact: boolean } | undefined;
  el.addEventListener('lr-search-change', event => { detail = event.detail; });
  expect(Boolean(el.shadowRoot!.querySelector('[part="limit"]'))).to.equal(false);
  expect(await el.search('i')).to.equal(0);
  expect(detail?.matchCount).to.equal(0);
  expect(detail?.matchCountExact).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);

  el.newText = '\u0130';
  await el.updateComplete;
  expect(await el.search('i')).to.equal(1);
  expect(detail?.matchCount).to.equal(1);
  expect(detail?.matchCountExact).to.equal(true);
});

it('updates the opt-in copy action while preserving the authored host attribute', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view></lr-diff-view>`);
  for (const enabled of [false, true, false]) {
    el.copyable = enabled;
    await el.updateComplete;
    expect(el.hasAttribute('copyable')).to.equal(false);
    expect(Boolean(el.shadowRoot!.querySelector('[part="copy-button"]'))).to.equal(enabled);
  }
  el.setAttribute('copyable', '');
  await el.updateComplete;
  expect(el.copyable).to.equal(true);
  el.copyable = false;
  await el.updateComplete;
  expect(el.hasAttribute('copyable')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="copy-button"]') === null).to.equal(true);
});

it('applies the action hover and pressed colors to the rendered buttons', async () => {
  const el = await fixture<HTMLElement>(html`<lr-diff-view copyable .newText=${'new'} .highlights=${[{ id: 'item', anchor: { kind: 'line-range', start: 0 } }]}></lr-diff-view>`);
  el.style.setProperty('--lr-transition-interactive', 'none');
  try {
    for (const [part, token] of [['copy-button', 'copy'], ['line-highlight-action', 'highlight-action']] as const) {
      const prefix = `--lr-diff-view-${token}`;
      el.style.setProperty(`${prefix}-hover-bg`, 'rgb(11, 22, 33)');
      el.style.setProperty(`${prefix}-active-bg`, 'rgb(44, 55, 66)');
      el.style.setProperty(`${prefix}-hover-color`, 'rgb(77, 88, 99)');
      el.style.setProperty(`${prefix}-active-color`, 'rgb(99, 88, 77)');
      const button = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      await hoverUntilMatched(button, part);
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(11, 22, 33)' &&
        getComputedStyle(button).color === 'rgb(77, 88, 99)', part);
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(44, 55, 66)' &&
        getComputedStyle(button).color === 'rgb(99, 88, 77)', part);
      await resetMouse();
    }
  } finally {
    await resetMouse();
  }
});

it('reuses the rendered diff rows when only copy chrome changes', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'a'} .newText=${'b'} layout="split"></lr-diff-view>`);
  const seam = el as unknown as { computeFolds(): unknown };
  const folds = seam.computeFolds.bind(el);
  let calls = 0;
  seam.computeFolds = () => { calls++; return folds(); };
  el.copyable = true;
  await el.updateComplete;
  expect(calls).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part=line]').length).to.equal(2);
  el.oldText = 'changed';
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('changed');
});

it('stops reporting an obsolete clipboard failure after its error listener removes the viewer', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable .newText=${'new'}></lr-diff-view>`);
  const restore = stubClipboard(navigator, undefined);
  try {
    const events: string[] = [];
    el.addEventListener('lr-error', () => { events.push('error'); el.remove(); });
    el.addEventListener('lr-copy-error', () => events.push('copy-error'));
    const failed = oneEvent(el, 'lr-error');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part=copy-button]')!.click();
    await failed;
    expect(events).to.deep.equal(['error']);
  } finally {
    restore();
  }
});

it('leaves the surrounding scroll position intact when the whole diff is visible in its own body', async () => {
  const outer = await fixture<HTMLDivElement>(html`<div style="height:50px;overflow:auto">
    <div style="height:220px"></div><lr-diff-view .newText=${'needle'}></lr-diff-view></div>`);
  const viewer = outer.querySelector<LyraDiffView>('lr-diff-view')!;
  expect(await viewer.scrollToAnchor({ kind: 'line-range', start: 0 })).to.equal(true);
  expect(outer.scrollTop).to.equal(0);
});

it('renders max-height without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraDiffView;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(
      html`<lr-diff-view max-height="12rem" .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.updateComplete;
    el.maxHeight = '10rem';
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('10rem');
});

it('handles hostile or revoked anchors without throwing and aligns non-integer end values across highlights and anchors', async () => {
  const revocable = Proxy.revocable({ kind: 'line-range', start: 0 }, {});
  let startGetterCalls = 0;
  let endGetterCalls = 0;
  const hostileStart: Record<string, unknown> = { kind: 'line-range' };
  Object.defineProperty(hostileStart, 'start', {
    enumerable: true,
    get() {
      startGetterCalls += 1;
      throw new Error('anchor start getter must not run');
    },
  });
  const hostileEnd: Record<string, unknown> = { kind: 'line-range', start: 0 };
  Object.defineProperty(hostileEnd, 'end', {
    enumerable: true,
    get() {
      endGetterCalls += 1;
      throw new Error('anchor end getter must not run');
    },
  });

  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'a\nb\nc'} .newText=${'a\nb\nd'}></lr-diff-view>`);
  (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 20;
  (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;

  el.highlights = [
    { id: 'revoked', anchor: revocable.proxy as never },
    { id: 'hostile-start', anchor: hostileStart as never },
    { id: 'hostile-end', anchor: hostileEnd as never },
    { id: 'nan-end', anchor: { kind: 'line-range', start: 1, end: Number.NaN } },
    { id: 'float-end', anchor: { kind: 'line-range', start: 2, end: 3.5 } },
  ];
  revocable.revoke();
  await el.updateComplete;

  expect(startGetterCalls).to.equal(0);
  expect(endGetterCalls).to.equal(0);
  expect(el.shadowRoot!.querySelector('[data-op-index="0"]')?.hasAttribute('data-highlight')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-op-index="1"]')?.hasAttribute('data-highlight')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-op-index="2"]')?.hasAttribute('data-highlight')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-op-index="3"]')?.hasAttribute('data-highlight')).to.equal(false);

  expect(await el.scrollToAnchor(revocable.proxy as never)).to.equal(false);
  expect(await el.scrollToAnchor(hostileStart as never)).to.equal(false);
  expect(await el.scrollToAnchor({ kind: 'line-range', start: 1, end: Number.NaN })).to.equal(true);
  expect(startGetterCalls).to.equal(0);
  expect(endGetterCalls).to.equal(0);
});

it('renders a leading fold marker in both split columns when contextLines is 0', async () => {
  const oldText = ['x1', 'x2', 'x3', 'a'].join('\n');
  const newText = ['x1', 'x2', 'x3', 'A'].join('\n');
  const el = await fixture<LyraDiffView>(html`
    <lr-diff-view layout="split" .oldText=${oldText} .newText=${newText} .contextLines=${0}></lr-diff-view>
  `);
  for (const [side, expectedChange] of [['old', 'remove'], ['new', 'add']] as const) {
    const lines = [...el.shadowRoot!.querySelectorAll(`[part="side"][data-side="${side}"] [part="line"]`)];
    expect(lines.map((line) => line.getAttribute('data-type'))).to.deep.equal(['fold', expectedChange]);
    expect(lines[0]!.textContent!.trim()).to.equal('3 unchanged lines');
  }
});

it('draws forced-colors highlight outlines and action hover/active indicators', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-diff-view
        .oldText=${'a\nb'}
        .newText=${'a\nc'}
        .highlights=${[
          { id: 'h1', anchor: { kind: 'line-range', start: 0 } },
          { id: 'h2', anchor: { kind: 'line-range', start: 1 } },
        ]}
        active-highlight-id="h2"
        style="--lr-transition-interactive: none"
      ></lr-diff-view>
    </div>
  `);
  const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
  const probe = document.createElement('div');
  probe.style.backgroundColor = 'Highlight';
  probe.style.color = 'HighlightText';
  probe.style.outlineColor = 'CanvasText';
  wrapper.append(probe);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const highlightColor = getComputedStyle(probe).backgroundColor;
    const highlightText = getComputedStyle(probe).color;
    const canvasText = getComputedStyle(probe).outlineColor;

    const inactiveLine = el.shadowRoot!.querySelector<HTMLElement>('[data-op-index="0"]')!;
    const activeLine = el.shadowRoot!.querySelector<HTMLElement>('[data-op-index="1"]')!;
    const inactiveStyle = getComputedStyle(inactiveLine);
    const activeStyle = getComputedStyle(activeLine);
    expect(inactiveStyle.outlineStyle).to.equal('solid');
    expect(inactiveStyle.outlineColor).to.equal(highlightColor);
    expect(parseFloat(inactiveStyle.outlineOffset) < 0).to.equal(true);
    expect(activeStyle.outlineStyle).to.equal('solid');
    expect(activeStyle.outlineColor).to.equal(canvasText);

    const action = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="line-highlight-action"]')!;
    await hoverUntilMatched(action, 'highlight action forced-colors hover');
    await waitUntil(
      () =>
        getComputedStyle(action).backgroundColor === highlightColor &&
        getComputedStyle(action).color === highlightText &&
        getComputedStyle(action).outlineStyle === 'solid',
      'highlight action forced-colors hover',
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(action).outlineStyle === 'double',
      'highlight action forced-colors active',
    );
  } finally {
    await resetMouse();
    probe.remove();
    await setForcedColors('none');
  }
});

it('renders no template whitespace under inherited white-space: pre', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="white-space: pre">
      <lr-diff-view
        copyable
        .oldText=${'x1\nx2\na'}
        .newText=${'x1\nx2\nb'}
        .contextLines=${0}
        .highlights=${[{ id: 'h1', anchor: { kind: 'line-range', start: 2 } }]}
      ></lr-diff-view>
    </div>
  `);
  const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);

  el.layout = 'split';
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);

  el.maxLines = 1;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});

it('treats a non-string search query as empty', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'null 42 undefined'} .newText=${'null 42 undefined b'}></lr-diff-view>`);
  const queries: unknown[] = [];
  el.addEventListener('lr-search-change', (event) => queries.push((event as CustomEvent<{ query: unknown }>).detail.query));
  for (const query of [null, undefined, 42]) expect(await el.search(query as unknown as string), String(query)).to.equal(0);
  expect(queries.every((query) => query === ''), JSON.stringify(queries)).to.equal(true);
});
