import { sendKeys } from '@web/test-runner-commands';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-chat-viewport.js";
import "../../lr-chat-message.js";
import "../../lr-virtual-list.js";
import type { LyraChatViewport } from "../../lr-chat-viewport.js";
import type { LyraVirtualList } from "../../layout/virtual-list/virtual-list.class.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { hoverUntilMatched, resetMouse } from "../../../../test/wtr-mouse.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

function sinkElement(
  politeness: "polite" | "assertive",
  doc: Document = document
): HTMLElement | null {
  return doc.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`
  );
}



// Returns a real lit-html TemplateResult (not a plain HTML string) -- a plain string
// interpolated via `${...}` in an `html` tagged template renders as escaped text, not parsed
// markup, which would leave `el.children` empty and defeat every index-based assertion below.
function row(text: string, heightPx = 40) {
  return html`<div style="block-size:${heightPx}px;box-sizing:border-box;">
    ${text}
  </div>`;
}

function dispatchScrollbarPointerDown(
  scroll: HTMLElement,
  owner: Window = window
): void {
  const rect = scroll.getBoundingClientRect();
  const width = Math.max(100, rect.width);
  Object.defineProperty(scroll, "offsetWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(scroll, "clientWidth", {
    configurable: true,
    value: width - 16,
  });
  scroll.dispatchEvent(
    new owner.PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      button: 0,
      clientX: rect.right - 1,
      clientY: rect.top + 1,
    })
  );
}

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', ['chatViewportLabel', 'newMessages']);
it("defaults to follow=true, bottomThreshold=24, unreadStartIndex=null, and live=off", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport></lr-chat-viewport>`
  )) as LyraChatViewport;
  expect(el.follow).to.be.true;
  expect(el.bottomThreshold).to.equal(24);
  expect(el.unreadStartIndex).to.equal(null);
  expect(el.live).to.equal("off");
});

it('parses the plain-HTML attribute string follow="false", not just a .follow property binding', async () => {
  // trueDefaultBooleanConverter's fromAttribute checks the literal string rather than Lit's
  // default presence-based Boolean converter, which can never distinguish an omitted attribute
  // from one explicitly written as the literal string "false" -- both would otherwise map to
  // `follow`'s own `true` default (auto-scroll-to-bottom staying engaged against the markup's
  // intent). Asserted with no subsequent `.follow = false` property assignment, unlike the fixtures
  // elsewhere in this file that set the attribute and then immediately overwrite it with a property
  // binding before ever asserting -- that pattern never actually proves the attribute string itself
  // was parsed.
  const el = (await fixture(
    html`<lr-chat-viewport follow="false"></lr-chat-viewport>`
  )) as LyraChatViewport;
  expect(el.follow).to.be.false;
});

it('inherits a 20px consumer font into the jump pill', async () => {
  const el = (await fixture(html`
    <lr-chat-viewport .follow=${false} style="block-size:100px;font-size:20px">
      ${row('Latest message')}
    </lr-chat-viewport>
  `)) as LyraChatViewport;
  await el.updateComplete;

  const pill = el.shadowRoot!.querySelector<HTMLElement>('[part="jump-pill"]')!;
  expect(getComputedStyle(pill).fontSize).to.equal('20px');
});

it('is role="log" with aria-live="off" and tabindex="0", labeled by the default or a custom label', async () => {
  const el = (await fixture(
    html`<lr-chat-viewport></lr-chat-viewport>`
  )) as LyraChatViewport;
  const scroll = el.shadowRoot!.querySelector('[part="scroll"]')!;
  expect(scroll.getAttribute("role")).to.equal("log");
  expect(scroll.getAttribute("aria-live")).to.equal("off");
  expect(scroll.getAttribute("tabindex")).to.equal("0");
  expect(scroll.getAttribute("aria-label")).to.equal("Conversation");

  const labeled = (await fixture(
    html`<lr-chat-viewport label="Support thread"></lr-chat-viewport>`
  )) as LyraChatViewport;
  expect(
    labeled
      .shadowRoot!.querySelector('[part="scroll"]')!
      .getAttribute("aria-label")
  ).to.equal("Support thread");
});

it('uses the localized default label when label is omitted', async () => {
  const el = (await fixture(
    html`<lr-chat-viewport></lr-chat-viewport>`
  )) as LyraChatViewport;
  expect(
    el.shadowRoot!.querySelector('[part="scroll"]')!.getAttribute('aria-label'),
  ).to.equal('Conversation');
});

it('reads back an omitted label as undefined, not the empty string', async () => {
  const el = (await fixture(
    html`<lr-chat-viewport></lr-chat-viewport>`
  )) as LyraChatViewport;
  expect(el.label).to.equal(undefined);
});

it('suppresses the localized default label when label is explicitly empty', async () => {
  const el = (await fixture(
    html`<lr-chat-viewport label=""></lr-chat-viewport>`
  )) as LyraChatViewport;
  expect(
    el.shadowRoot!.querySelector('[part="scroll"]')!.getAttribute('aria-label'),
  ).to.equal('');
});

it("pins overflow-x explicitly alongside overflow-y so the transcript never grows a phantom horizontal scrollbar", async () => {
  // Per the CSS overflow spec, pinning only overflow-y to a non-'visible' value still forces the
  // other axis's *used* value to 'auto' (never 'visible') -- so a sub-pixel-wide inline code span
  // or a fractional-width bubble under zoom could trip a spurious horizontal scrollbar unless
  // overflow-x is pinned explicitly too (mirrors lr-tab-group's fix for the identical bug class).
  const el = (await fixture(
    html`<lr-chat-viewport></lr-chat-viewport>`
  )) as LyraChatViewport;
  const scroll = getComputedStyle(
    el.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement
  );
  expect(scroll.overflowX).to.equal("hidden");
  expect(scroll.overflowY).to.equal("auto");
});

it("routes opt-in announcements through a light-DOM sink while keeping the meaningful shadow log non-live", async () => {
  const polite = (await fixture(
    html`<lr-chat-viewport live="polite"
      ><div>Existing message</div></lr-chat-viewport
    >`
  )) as LyraChatViewport;
  const log = polite.shadowRoot!.querySelector('[role="log"]')!;
  expect(polite.live).to.equal("polite");
  expect(log.getAttribute("aria-live")).to.equal("off");
  expect(
    sinkTexts("polite"),
    "declarative content must stay silent on first mount"
  ).to.deep.equal([]);

  for (let i = 0; i < 2; i++) {
    const message = document.createElement("div");
    message.textContent = "Repeated message";
    polite.append(message);
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(
    sinkTexts("polite"),
    "identical additions must remain separate so assistive technology reads both"
  ).to.deep.equal(["Repeated message", "Repeated message"]);

  polite.live = "assertive";
  await polite.updateComplete;
  expect(log.getAttribute("aria-live")).to.equal("off");
  expect(sinkElement("polite") === null).to.be.true;
  expect(sinkElement("assertive") !== null).to.equal(true);

  polite.live = "off";
  await polite.updateComplete;
  expect(log.getAttribute("aria-live")).to.equal("off");
  expect(sinkElement("assertive") === null).to.be.true;
  const silent = document.createElement("div");
  silent.textContent = "Not announced";
  polite.append(silent);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(sinkElement("polite") === null).to.be.true;
  expect(sinkElement("assertive") === null).to.be.true;
});

it("announces slot additions when MutationObserver is unavailable", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, "MutationObserver");
  Object.defineProperty(window, "MutationObserver", {
    configurable: true,
    value: undefined,
  });
  try {
    const el = (await fixture(
      html`<lr-chat-viewport live="polite"></lr-chat-viewport>`
    )) as LyraChatViewport;
    const message = document.createElement("div");
    message.textContent = "Slot fallback announcement";
    el.append(message);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;

    expect(sinkTexts("polite")).to.deep.equal([
      "Slot fallback announcement",
    ]);
  } finally {
    if (descriptor) Object.defineProperty(window, "MutationObserver", descriptor);
    else Reflect.deleteProperty(window, "MutationObserver");
  }
});

it("does not re-announce an existing node when it is moved, but announces a new node with repeated text", async () => {
  const el = (await fixture(html`
    <lr-chat-viewport live="polite"
      ><div id="first">Repeated</div>
      <div id="second">Other</div></lr-chat-viewport
    >
  `)) as LyraChatViewport;
  const first = el.querySelector("#first")!;
  el.append(first);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(
    sinkTexts("polite"),
    "moving the same node is reconciliation, not a new message"
  ).to.deep.equal([]);

  const newNode = document.createElement("div");
  newNode.textContent = "Repeated";
  el.append(newNode);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(sinkTexts("polite")).to.deep.equal(["Repeated"]);
});

it("announces only accessibility-visible text from newly appended children", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport live="polite"></lr-chat-viewport>`
  )) as LyraChatViewport;

  const hidden = document.createElement("div");
  hidden.hidden = true;
  hidden.textContent = "Hidden attribute";
  const inert = document.createElement("div");
  inert.setAttribute("inert", "");
  inert.textContent = "Inert subtree";
  const ariaHidden = document.createElement("div");
  ariaHidden.setAttribute("aria-hidden", " TRUE ");
  ariaHidden.textContent = "ARIA-hidden subtree";
  const displayNone = document.createElement("div");
  displayNone.style.display = "none";
  displayNone.textContent = "Display-none subtree";
  const contentHidden = document.createElement("div");
  contentHidden.style.contentVisibility = "hidden";
  contentHidden.textContent = "Content-visibility subtree";
  const visibilityHidden = document.createElement("div");
  visibilityHidden.style.visibility = "hidden";
  visibilityHidden.textContent = "Visibility-hidden text";

  const visible = document.createElement("div");
  visible.append("Visible message ");
  const hiddenDescendant = document.createElement("span");
  hiddenDescendant.hidden = true;
  hiddenDescendant.textContent = "hidden descendant";
  const inertDescendant = document.createElement("span");
  inertDescendant.setAttribute("inert", "");
  inertDescendant.textContent = "inert descendant";
  const ariaHiddenDescendant = document.createElement("span");
  ariaHiddenDescendant.setAttribute("aria-hidden", "true");
  ariaHiddenDescendant.textContent = "aria-hidden descendant";
  const displayNoneDescendant = document.createElement("span");
  displayNoneDescendant.style.display = "none";
  displayNoneDescendant.textContent = "display-none descendant";
  const namedDescendant = document.createElement("span");
  namedDescendant.setAttribute("aria-label", "Accessible detail");
  namedDescendant.textContent = "unexposed label source";
  const script = document.createElement("script");
  script.type = "application/json";
  script.textContent = "script content";
  visible.append(
    hiddenDescendant,
    inertDescendant,
    ariaHiddenDescendant,
    displayNoneDescendant,
    namedDescendant,
    script
  );

  el.append(
    hidden,
    inert,
    ariaHidden,
    displayNone,
    contentHidden,
    visibilityHidden,
    visible
  );
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(sinkTexts("polite")).to.deep.equal([
    "Visible message Accessible detail",
  ]);
});

it("announces only composed content from custom elements, closed details, and replaced elements", async () => {
  const message = (await fixture(html`
    <lr-chat-message status="sent">
      Visible message body
      <div slot="failure">Unassigned failure details</div>
    </lr-chat-message>
  `)) as HTMLElement & { updateComplete: Promise<unknown> };
  await message.updateComplete;
  message.remove();
  const el = (await fixture(
    html`<lr-chat-viewport live="polite"></lr-chat-viewport>`
  )) as LyraChatViewport;
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Visible summary";
  const closedContent = document.createElement("span");
  closedContent.textContent = "Closed detail content";
  details.append(summary, closedContent);
  const image = document.createElement("img");
  image.alt = "Architecture diagram";

  el.append(message, details, image);
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(sinkTexts("polite")).to.deep.equal([
    "Assistant Visible message body",
    "Visible summary",
    "Architecture diagram",
  ]);
});

it("announces a freshly created lr-chat-message exactly once, after its own first render", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport live="polite"
      ><lr-chat-message message-role="assistant" status="sent"
        ><p>Restored history</p></lr-chat-message
      ></lr-chat-viewport
    >`
  )) as LyraChatViewport;
  await nextFrame();

  // Created and appended in one go, the way a framework or a streaming host does it: the message
  // has not rendered its own shadow tree yet when the insertion is observed, so its slotted
  // paragraph is not part of the composed tree at that moment.
  const message = document.createElement("lr-chat-message") as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  message.setAttribute("message-role", "assistant");
  message.setAttribute("status", "sent");
  const paragraph = document.createElement("p");
  paragraph.textContent = "Fresh reply";
  message.append(paragraph);
  el.append(message);

  await message.updateComplete;
  await waitUntil(
    () => sinkTexts("polite").length > 0,
    "the new message was never announced"
  );
  await nextFrame();
  expect(sinkTexts("polite")).to.deep.equal(["Assistant Fresh reply"]);

  el.append(el.querySelector("lr-chat-message")!);
  await message.updateComplete;
  await nextFrame();
  expect(
    sinkTexts("polite"),
    "reordering restored history stays silent"
  ).to.deep.equal(["Assistant Fresh reply"]);
});

it("does not announce a deferred message that was removed before it rendered", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport live="polite"></lr-chat-viewport>`
  )) as LyraChatViewport;
  const message = document.createElement("lr-chat-message") as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  message.textContent = "Withdrawn reply";
  el.append(message);
  message.remove();
  await message.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextFrame();
  expect(sinkTexts("polite")).to.deep.equal([]);
});

it("releases and re-acquires its opt-in announcement sink after cross-document adoption", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport live="polite"
      ><div>Existing message</div></lr-chat-viewport
    >`
  )) as LyraChatViewport;
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;

  try {
    frameDocument.body.append(el);
    const message = frameDocument.createElement("div");
    message.textContent = "Inside frame";
    el.append(message);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      sinkElement("polite") === null,
      "the old document must release the adopted viewport"
    ).to.be.true;
    expect(sinkTexts("polite", frameDocument)).to.deep.equal(["Inside frame"]);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it("rebinds observers, animation frames, reduced motion, and drag listeners to its adopted owner realm", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport live="polite"
      ><div>Existing message</div></lr-chat-viewport
    >`
  )) as LyraChatViewport;
  el.remove();
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerDocument = iframe.contentDocument!;
  const ownerWindow = iframe.contentWindow!;
  const originalResizeObserver = ownerWindow.ResizeObserver;
  const originalMutationObserver = ownerWindow.MutationObserver;
  const originalRequestAnimationFrame = ownerWindow.requestAnimationFrame;
  const originalCancelAnimationFrame = ownerWindow.cancelAnimationFrame;
  const originalMatchMedia = ownerWindow.matchMedia;
  const originalAddEventListener = ownerWindow.addEventListener;
  const originalRemoveEventListener = ownerWindow.removeEventListener;
  const frameCallbacks = new Map<number, FrameRequestCallback>();
  const canceledFrames: number[] = [];
  const addedPointerListeners: string[] = [];
  const removedPointerListeners: string[] = [];
  const resizeCallbacks: ResizeObserverCallback[] = [];
  let contentMutationCallback: MutationCallback | undefined;
  const mediaQueries: string[] = [];
  let nextFrameId = 400;
  let resizeObserverConstructions = 0;
  let resizeObserverDisconnects = 0;
  let mutationObserverConstructions = 0;
  let mutationObserverDisconnects = 0;

  class FrameResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      resizeObserverConstructions++;
      resizeCallbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {
      resizeObserverDisconnects++;
    }
  }

  class FrameMutationObserver {
    private readonly callback: MutationCallback;
    constructor(callback: MutationCallback) {
      mutationObserverConstructions++;
      this.callback = callback;
    }
    observe(target: Node): void {
      if (target === el) contentMutationCallback = this.callback;
    }
    disconnect(): void {
      mutationObserverDisconnects++;
    }
    takeRecords(): MutationRecord[] {
      return [];
    }
  }

  ownerWindow.ResizeObserver =
    FrameResizeObserver as unknown as typeof ResizeObserver;
  ownerWindow.MutationObserver =
    FrameMutationObserver as unknown as typeof MutationObserver;
  ownerWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    const id = ++nextFrameId;
    frameCallbacks.set(id, callback);
    return id;
  }) as typeof ownerWindow.requestAnimationFrame;
  ownerWindow.cancelAnimationFrame = ((id: number) => {
    canceledFrames.push(id);
    frameCallbacks.delete(id);
  }) as typeof ownerWindow.cancelAnimationFrame;
  ownerWindow.matchMedia = ((query: string) => {
    mediaQueries.push(query);
    return {
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    };
  }) as typeof ownerWindow.matchMedia;
  ownerWindow.addEventListener = function (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ) {
    if (type.startsWith("pointer") || type === "lostpointercapture") {
      addedPointerListeners.push(type);
    }
    originalAddEventListener.call(ownerWindow, type, listener, options);
  } as typeof ownerWindow.addEventListener;
  ownerWindow.removeEventListener = function (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions
  ) {
    if (type.startsWith("pointer") || type === "lostpointercapture") {
      removedPointerListeners.push(type);
    }
    originalRemoveEventListener.call(ownerWindow, type, listener, options);
  } as typeof ownerWindow.removeEventListener;

  try {
    ownerDocument.body.append(ownerDocument.adoptNode(el));
    await el.updateComplete;
    expect(resizeObserverConstructions).to.equal(2);
    expect(
      mutationObserverConstructions,
      "base and content observers use the adopted window"
    ).to.be.at.least(2);
    expect(contentMutationCallback).to.be.a("function");

    const staleResizeCallbacks = resizeCallbacks.slice();
    const staleMutationCallback = contentMutationCallback!;
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    let staleScrollCalls = 0;
    scroll.scrollTo = () => {
      staleScrollCalls++;
    };
    const observerControls = el as unknown as {
      armObservers(): void;
      growthFrame: { readonly pending: boolean };
      teardownObservers(): void;
    };
    observerControls.teardownObservers();
    observerControls.armObservers();
    expect(resizeObserverConstructions).to.equal(4);
    expect(
      contentMutationCallback,
      "rearm installs a new content observer callback"
    ).to.not.equal(staleMutationCallback);

    for (const callback of staleResizeCallbacks) {
      callback([], {} as ResizeObserver);
      callback([], {} as ResizeObserver);
    }
    const staleMessage = ownerDocument.createElement("div");
    staleMessage.textContent = "Stale observer message";
    staleMutationCallback(
      [{ addedNodes: [staleMessage] } as unknown as MutationRecord],
      {} as MutationObserver
    );
    expect(
      observerControls.growthFrame.pending,
      "stale callbacks must not schedule current-realm work"
    ).to.equal(false);
    expect(
      staleScrollCalls,
      "a stale scroll observer must not move the current viewport"
    ).to.equal(0);
    expect(
      sinkTexts("polite", ownerDocument),
      "a stale mutation observer must not announce"
    ).to.deep.equal([]);

    const message = ownerDocument.createElement("div");
    message.textContent = "Frame message";
    el.append(message);
    contentMutationCallback!(
      [{ addedNodes: [message] } as unknown as MutationRecord],
      {} as MutationObserver
    );

    scroll.dispatchEvent(
      new ownerWindow.WheelEvent("wheel", { bubbles: true, composed: true })
    );
    dispatchScrollbarPointerDown(scroll, ownerWindow);
    expect(
      frameCallbacks.size,
      "growth and user-intent frames use the adopted window"
    ).to.equal(2);
    expect(addedPointerListeners).to.include.members([
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ]);

    const firstExpiryId = Math.max(...frameCallbacks.keys());
    const firstExpiry = frameCallbacks.get(firstExpiryId)!;
    frameCallbacks.delete(firstExpiryId);
    firstExpiry(0);
    expect(
      frameCallbacks.size,
      "the nested expiry frame stays in the adopted window"
    ).to.equal(2);

    el.follow = false;
    await el.updateComplete;
    el.scrollToBottom({ behavior: "smooth" });
    await el.updateComplete;
    expect(mediaQueries).to.include("(prefers-reduced-motion: reduce)");

    const pendingAtDisconnect = [...frameCallbacks.keys()];
    el.remove();
    expect(resizeObserverDisconnects).to.equal(resizeObserverConstructions);
    expect(mutationObserverDisconnects).to.equal(mutationObserverConstructions);
    expect(canceledFrames).to.include.members(pendingAtDisconnect);
    expect(frameCallbacks.size).to.equal(0);
    expect(removedPointerListeners).to.include.members([
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ]);
  } finally {
    el.remove();
    ownerWindow.ResizeObserver = originalResizeObserver;
    ownerWindow.MutationObserver = originalMutationObserver;
    ownerWindow.requestAnimationFrame = originalRequestAnimationFrame;
    ownerWindow.cancelAnimationFrame = originalCancelAnimationFrame;
    ownerWindow.matchMedia = originalMatchMedia;
    ownerWindow.addEventListener = originalAddEventListener;
    ownerWindow.removeEventListener = originalRemoveEventListener;
    iframe.remove();
  }
});

it('forwards a host aria-label to the role="log" element, winning over the label property', async () => {
  const el = (await fixture(
    html`<lr-chat-viewport
      aria-label="Team thread"
      label="Support thread"
    ></lr-chat-viewport>`
  )) as LyraChatViewport;
  const scroll = el.shadowRoot!.querySelector('[part="scroll"]')!;
  // An aria-label on the custom-element host itself never names the shadow-side log element --
  // the forwarded accessibleLabel property is what actually reaches the role.
  expect(el.accessibleLabel).to.equal("Team thread");
  expect(scroll.getAttribute("aria-label")).to.equal("Team thread");

  // Presence, not truthiness, controls precedence: an explicitly empty host name stays empty.
  el.accessibleLabel = "";
  await el.updateComplete;
  expect(scroll.getAttribute("aria-label")).to.equal("");

  // Clearing the forwarded name falls back to the label property.
  el.accessibleLabel = null;
  await el.updateComplete;
  expect(scroll.getAttribute("aria-label")).to.equal("Support thread");
});

it('keeps the jump pill horizontally centered under dir="rtl" by flipping its translate sign', async () => {
  const pillTranslateX = async (dirAttr: string): Promise<number> => {
    const el = (await fixture(
      html`<lr-chat-viewport dir=${dirAttr} style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector(
      '[part="jump-pill"]'
    ) as HTMLElement;
    return new DOMMatrixReadOnly(getComputedStyle(pill).transform).m41;
  };
  // inset-inline-start: 50% anchors the pill to the physical right edge under RTL, so the
  // centering translateX must resolve leftward (negative) in LTR and rightward (positive) in RTL.
  expect(await pillTranslateX("ltr")).to.be.lessThan(0);
  expect(await pillTranslateX("rtl")).to.be.greaterThan(0);
});

describe("slotted mode -- follow/release/re-engage state machine", () => {
  it("auto-scrolls to the end as content grows while following", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:120px" unread-start-index="0"
        >${[1, 2, 3].map((n) => row(`m${n}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    const before = scroll.scrollTop;

    const extra = document.createElement("div");
    extra.style.blockSize = "40px";
    extra.textContent = "m4";
    el.appendChild(extra);
    await nextFrame();
    await nextFrame();

    expect(scroll.scrollTop).to.be.greaterThan(before);
    expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
      scroll.scrollHeight,
      1
    );
  });

  it("releases follow on a user wheel scroll-up past bottomThreshold, and fires lr-follow-change", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
      scroll.scrollHeight,
      1
    );

    const eventPromise = oneEvent(el, "lr-follow-change");
    scroll.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    const ev = await eventPromise;
    expect(ev.detail).to.deep.equal({ following: false });
    expect(el.follow).to.be.false;
  });

  it("falls back to the documented default distance when bottom-threshold is non-finite or negative, instead of permanently blocking re-engagement", async () => {
    const expectReengages = async (bottomThreshold: string) => {
      const el = (await fixture(
        html`<lr-chat-viewport
          style="block-size:100px"
          bottom-threshold=${bottomThreshold}
          >${Array.from({ length: 10 }, (_, i) =>
            row(`m${i}`)
          )}</lr-chat-viewport
        >`
      )) as LyraChatViewport;
      el.follow = false;
      await el.updateComplete;
      await nextFrame();
      const scroll = el.shadowRoot!.querySelector(
        '[part="scroll"]'
      ) as HTMLElement;
      scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight; // exactly at the end
      scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
      expect(
        el.follow,
        `bottom-threshold="${bottomThreshold}" must not permanently block reaching the bottom (a NaN comparison is always false)`
      ).to.be.true;
    };
    await expectReengages("not-a-number");
    await expectReengages("-10");
  });

  it("does not release follow for a programmatic/layout-driven scroll with no preceding intent gesture", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    // A scroll event with no preceding wheel/touch/keydown/pointerdown intent gesture -- e.g. the
    // component's own scrollTo() call settling, or a layout shift.
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    await nextFrame();
    expect(fired).to.be.false;
    expect(el.follow).to.be.true;
  });

  it("re-engages follow once scroll naturally reaches the bottom again", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;

    scroll.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    await nextFrame();
    expect(el.follow).to.be.false;

    const eventPromise = oneEvent(el, "lr-follow-change");
    scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    const ev = await eventPromise;
    expect(ev.detail).to.deep.equal({ following: true });
    expect(el.follow).to.be.true;
  });

  it("never fires lr-follow-change for the initial mount state", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport></lr-chat-viewport>`
    )) as LyraChatViewport;
    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    await el.updateComplete;
    await nextFrame();
    expect(fired).to.be.false;
  });

  it("does not treat a pointer press on transcript content as a scrollbar drag", async () => {
    const el = (await fixture(html`
      <lr-chat-viewport style="block-size:100px"
        ><button>Message action</button></lr-chat-viewport
      >
    `)) as LyraChatViewport;
    const button = el.querySelector("button")!;
    button.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        button: 0,
      })
    );
    expect(
      (el as unknown as { scrollbarDragActive: boolean }).scrollbarDragActive
    ).to.be.false;
  });

  it("clears scrollbarDragActive on a pointerup outside the scroll part, so a later layout-shift scroll away from the bottom does not spuriously release follow", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;

    // A scrollbar-drag start, then a release that lands outside [part="scroll"] entirely (e.g.
    // the native scrollbar thumb, or the pointer having left the element mid-drag) -- dispatched
    // directly on window, never bubbling through the scroll part.
    dispatchScrollbarPointerDown(scroll);
    window.dispatchEvent(new PointerEvent("pointerup"));

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    // A layout shift moves the scroll position away from the bottom with no wheel/touch/keydown
    // gesture, and -- assuming the drag above actually ended -- no active scrollbar drag either.
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    expect(
      fired,
      "a stuck scrollbarDragActive flag would misattribute this as a user release"
    ).to.be.false;
    expect(el.follow).to.be.true;
  });

  for (const releaseEventType of ["pointercancel", "lostpointercapture"]) {
    it(`clears scrollbarDragActive on a ${releaseEventType} (drag interrupted without a pointerup), so a later layout-shift scroll away from the bottom does not spuriously release follow`, async () => {
      const el = (await fixture(
        html`<lr-chat-viewport style="block-size:100px"
          >${Array.from({ length: 10 }, (_, i) =>
            row(`m${i}`)
          )}</lr-chat-viewport
        >`
      )) as LyraChatViewport;
      await el.updateComplete;
      await nextFrame();
      const scroll = el.shadowRoot!.querySelector(
        '[part="scroll"]'
      ) as HTMLElement;

      // A scrollbar-drag start interrupted by a system gesture (pointercancel) or a loss of
      // implicit pointer capture (lostpointercapture) -- neither is a pointerup, so a listener
      // that only tears down on pointerup would never see this and would leave the flag stuck.
      dispatchScrollbarPointerDown(scroll);
      window.dispatchEvent(new PointerEvent(releaseEventType));

      let fired = false;
      el.addEventListener("lr-follow-change", () => (fired = true));
      scroll.scrollTop = 0;
      scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
      expect(
        fired,
        "a stuck scrollbarDragActive flag would misattribute this as a user release"
      ).to.be.false;
      expect(el.follow).to.be.true;
    });
  }
});

describe("scrollToBottom()", () => {
  it("scrolls to the end and re-engages a released follow", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px" follow="false"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    scroll.scrollTop = 0;

    el.scrollToBottom({ behavior: "auto" });
    await nextFrame();
    expect(el.follow).to.be.true;
    expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
      scroll.scrollHeight,
      1
    );
  });

  it('forces an instant scroll under prefers-reduced-motion', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) => {
      const nativeQuery = originalMatchMedia.call(window, query);
      return new Proxy(nativeQuery, {
        get(target, property) {
          if (property === 'matches') return query === "(prefers-reduced-motion: reduce)";
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    try {
      const el = (await fixture(
        html`<lr-chat-viewport style="block-size:100px"
          >${Array.from({ length: 10 }, (_, i) =>
            row(`m${i}`)
          )}</lr-chat-viewport
        >`
      )) as LyraChatViewport;
      await el.updateComplete;
      await nextFrame();
      const scroll = el.shadowRoot!.querySelector(
        '[part="scroll"]'
      ) as HTMLElement;
      scroll.scrollTop = 0;
      el.scrollToBottom({ behavior: "smooth" });
      await nextFrame();
      // Reduced motion forces an immediate jump rather than an animated scroll.
      expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
        scroll.scrollHeight,
        1
      );
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe("jump pill", () => {
  it("is absent while following and appears once follow is released", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part="jump-pill"]') == null).to.be
      .true;

    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]');
    expect(pill != null).to.equal(true);
  });

  it('shows the shipped text label when icon-only mode is unset', async () => {
    const viewport = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport follow="false" style="block-size:100px">
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `);
    const pill = viewport.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal('Jump to latest');
    expect(pill.hasAttribute('aria-label')).to.equal(false);
    expect(pill.querySelectorAll('svg')).to.have.lengthOf(0);
  });

  it('keeps the localized icon button action, unread description, and keyboard focus repair', async () => {
    const viewport = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport
        follow="false"
        jump-icon-only
        unread-start-index="8"
        style="block-size:100px"
        .strings=${{ jumpToLatest: 'Go to the end' }}
      >
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `);
    const pill = viewport.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal('');
    expect(pill.getAttribute('aria-label')).to.equal('Go to the end');
    expect(pill.getAttribute('aria-description')).to.equal('2 new messages');
    expect(pill.querySelector('svg')?.getAttribute('aria-hidden')).to.equal('true');
    const rect = pill.getBoundingClientRect();
    expect(rect.width).to.be.closeTo(rect.height, 0.1);
    expect(rect.width).to.be.at.least(parseFloat(getComputedStyle(pill).minInlineSize));
    await expect(viewport).to.be.accessible();
    await focusByKeyboard(pill);
    await sendKeys({ press: 'Enter' });
    await viewport.updateComplete;
    expect(viewport.follow).to.equal(true);
    expect(viewport.shadowRoot!.activeElement?.getAttribute('part')).to.equal('scroll');
  });

  it("shows a pluralized unread count once unreadStartIndex yields a positive count", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px" unread-start-index="8"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent).to.include("2"); // 10 total - 8 unread-start = 2 new
  });

  it("formats the unread count with the effective locale and honors a strings override", async () => {
    const el = (await fixture(html`
      <lr-chat-viewport
        lang="ar-EG"
        style="block-size:100px"
        unread-start-index="8"
        .strings=${{
          newMessagesCount: {
            one: "{count} رسالة جديدة",
            other: "{count} رسائل جديدة",
          },
        }}
      >
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `)) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal("٢ رسائل جديدة");
  });

  it("activating the pill calls scrollToBottom()", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector('[part="jump-pill"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(el.follow).to.be.true;
  });

  it("moves focus from the disappearing jump pill to the slotted transcript scroll owner", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;

    const pill = el.shadowRoot!.querySelector(
      '[part="jump-pill"]'
    ) as HTMLButtonElement;
    pill.focus();
    pill.click();
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "scroll"
    );
  });

  it("does not reclaim focus when a pill activation moves it to an external target", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-chat-viewport style="block-size:100px">
          ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
        </lr-chat-viewport>
        <button id="newer-chat-focus">Newer focus</button>
      </div>
    `);
    const el = wrapper.querySelector("lr-chat-viewport") as LyraChatViewport;
    const newer = wrapper.querySelector(
      "#newer-chat-focus"
    ) as HTMLButtonElement;
    el.follow = false;
    await el.updateComplete;

    const pill = el.shadowRoot!.querySelector(
      '[part="jump-pill"]'
    ) as HTMLButtonElement;
    pill.focus();
    el.addEventListener("click", () => newer.focus(), { once: true });
    pill.click();
    await el.updateComplete;

    expect(document.activeElement?.id).to.equal("newer-chat-focus");
  });

  it("renders the jump-pill hover state", async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport
        .follow=${false}
        style="block-size:100px; --lr-color-brand-quiet: rgb(1, 2, 3)"
      >
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `);
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector<HTMLElement>('[part="jump-pill"]')!;
    try {
      await hoverUntilMatched(pill, 'the real pointer never hovered the jump pill');
      await waitUntil(
        () => getComputedStyle(pill).backgroundColor === 'rgb(1, 2, 3)',
        'the jump pill did not paint its hover fill',
      );
    } finally {
      await resetMouse();
    }
  });

  it('shows "Jump to latest" when there is no positive unread count', async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal("Jump to latest");
  });
});

describe("unread divider (slotted mode)", () => {
  it("positions the divider above the child at unreadStartIndex", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="2"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const divider = el.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    expect(divider != null).to.equal(true);
    expect(divider.getAttribute("aria-hidden")).to.equal("true");
    const semanticBoundary = el.querySelector(
      "[data-lr-chat-viewport-unread-boundary]"
    ) as HTMLElement;
    expect(semanticBoundary.getAttribute("role")).to.equal("separator");
    expect(semanticBoundary.getAttribute("aria-label")).to.equal(
      "New messages"
    );
    expect(semanticBoundary.nextElementSibling?.textContent?.trim()).to.equal(
      "m2"
    );
    expect(parseFloat(divider.style.top)).to.equal(80); // 2 rows * 40px
  });

  it("updates both unread-divider names after a strings override", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="2"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();

    const semanticBoundary = el.querySelector(
      "[data-lr-chat-viewport-unread-boundary]"
    ) as HTMLElement;
    expect(semanticBoundary.getAttribute("aria-label")).to.equal("New messages");

    el.strings = { newMessages: "Unread updates" };
    await el.updateComplete;

    const divider = el.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    expect(divider.textContent?.trim()).to.equal("Unread updates");
    expect(semanticBoundary.getAttribute("aria-label")).to.equal(
      "Unread updates"
    );
  });

  it("repositions the divider for a post-mount unreadStartIndex change within a single update", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="1"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();

    el.unreadStartIndex = 3;
    // `updateComplete` resolves `false` exactly when a property written during the update cycle
    // scheduled *another* update -- the same condition behind Lit's dev-mode "scheduled an update
    // after an update completed" warning, which `WTR_STRICT_CONSOLE=1` (full-engine.yml) turns
    // into a thrown error that rejects this very promise. Measuring the divider's offset after
    // the commit and writing it back to reactive state is precisely that pattern, so this
    // assertion is red in both modes until the measurement moves ahead of render.
    const settledInOneUpdate = await el.updateComplete;
    expect(
      settledInOneUpdate,
      "repositioning the unread divider must not schedule a second update"
    ).to.equal(true);

    // Geometry, not just presence: [part='unread-divider'] is translateY(-50%)'d over its own
    // `top`, so its vertical center must land on the leading edge of the first unread row.
    const divider = el.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    const boundary = el.querySelector(
      "[data-lr-chat-viewport-unread-boundary]"
    ) as HTMLElement;
    const firstUnread = boundary.nextElementSibling as HTMLElement;
    expect(firstUnread.textContent?.trim()).to.equal("m3");
    const dividerRect = divider.getBoundingClientRect();
    const firstUnreadRect = firstUnread.getBoundingClientRect();
    expect(
      dividerRect.top + dividerRect.height / 2,
      "the divider must render centered on the top edge of the first unread row"
    ).to.be.closeTo(firstUnreadRect.top, 1);
    expect(parseFloat(divider.style.top)).to.equal(120); // 3 rows * 40px
  });

  it("renders no divider when unreadStartIndex is null", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part="unread-divider"]') == null).to
      .be.true;
    // `null` is the one true "disabled" sentinel -- confirmed untouched by the clamping in the
    // next test, which normalizes every other (non-null) value to a safe non-negative integer.
    expect(el.unreadStartIndex).to.equal(null);
  });

  it("clamps a non-finite or negative unread-start-index to a safe non-negative index instead of silently disabling the divider", async () => {
    const negative = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="-3"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await negative.updateComplete;
    await nextFrame();
    const negativeDivider = negative.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    expect(
      negativeDivider != null,
      "a negative index must clamp to 0, not silently disable the divider"
    ).to.equal(true);
    expect(parseFloat(negativeDivider.style.top)).to.equal(0);

    const nonFinite = (await fixture(
      html`<lr-chat-viewport
        style="block-size:200px"
        unread-start-index="not-a-number"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await nonFinite.updateComplete;
    await nextFrame();
    expect(
      nonFinite.shadowRoot!.querySelector('[part="unread-divider"]'),
      "NaN must clamp the same way as a negative index"
    ).to.exist;
  });

  it("scrollToUnread scrolls to the divider and returns true; false when unreadStartIndex is null", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px" unread-start-index="8"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    scroll.scrollTop = 0;

    const result = el.scrollToUnread({ behavior: "auto" });
    await nextFrame();
    expect(result).to.be.true;
    expect(scroll.scrollTop).to.be.closeTo(320, 1); // 8 rows * 40px

    const noUnread = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${row("only")}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    expect(noUnread.scrollToUnread()).to.be.false;
  });

  it("renders no divider when unreadStartIndex is beyond the available children", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="50"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part="unread-divider"]') == null).to
      .be.true;
    expect(el.querySelector("[data-lr-chat-viewport-unread-boundary]") == null)
      .to.be.true;
  });
});

describe("virtual mode", () => {
  function virtualFixtureMarkup(itemCount: number) {
    return html`
      <lr-chat-viewport style="block-size:120px">
        <lr-virtual-list
          style="--lr-virtual-list-height:120px"
          row-height="40"
          .items=${Array.from({ length: itemCount }, (_, i) => i)}
          .renderItem=${(item: unknown) => html`row ${item}`}
          .keyFunction=${(item: unknown) => item as number}
        ></lr-virtual-list>
      </lr-chat-viewport>
    `;
  }

  it('clears settled virtual keyboard intent before later programmatic scrolling with and without reduced motion', async () => {
    const original = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'no-preference';
    try {
      for (const preference of ['no-preference', 'reduce'] as const) {
        await setReducedMotion(preference);
        const el = await fixture<LyraChatViewport>(virtualFixtureMarkup(60));
        el.bottomThreshold = 200;
        const list = el.querySelector('lr-virtual-list') as LyraVirtualList;
        await list.updateComplete;
        const scroll = list.scrollContainer!;
        await waitUntil(() => scroll.scrollTop > 2000);
        await focusByKeyboard(scroll);
        await nextFrame();
        const initial = scroll.scrollTop;
        const settled = oneEvent(scroll, 'scrollend');
        await sendKeys({ press: 'ArrowUp' });
        await settled;
        await nextFrame();
        await nextFrame();
        expect(scroll.scrollTop).to.be.lessThan(initial);
        expect(el.follow).to.equal(true);
        scroll.scrollTop = 0;
        await nextFrame();
        await nextFrame();
        expect(el.follow).to.equal(true);
      }
    } finally { await setReducedMotion(original); }
  });

  // No `--lr-virtual-list-height` override anywhere: this is the consumer-CSS-free shape the
  // sizing fix is about. Every other fixture in this describe block deliberately keeps its own
  // inline override, which must keep winning (a document-tree inline style beats a ::slotted()
  // declaration from this component's shadow tree).
  function unsizedVirtualFixtureMarkup(itemCount: number, hostStyle: string) {
    return html`
      <div style=${hostStyle}>
        <lr-chat-viewport>
          <lr-virtual-list
            row-height="40"
            .items=${Array.from({ length: itemCount }, (_, i) => i)}
            .renderItem=${(item: unknown) => html`row ${item}`}
            .keyFunction=${(item: unknown) => item as number}
          ></lr-virtual-list>
        </lr-chat-viewport>
      </div>
    `;
  }

  // Regression guard for a latent styling bug found while fixing the sizing: virtual mode's layout
  // rules were written as `:host(:has(> lr-virtual-list))`, and `:has()` is invalid inside
  // `:host()` (Chromium reports `CSS.supports('selector(:host(:has(> em)))')` as false), so the
  // whole rule was dropped -- [part="scroll"] kept its own padding and overflow in virtual mode
  // and [part="content"] never got a resolvable height for the list to size against.
  it('hands scrolling to the slotted list: [part="scroll"] stops scrolling and drops its padding', async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = getComputedStyle(
      el.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement
    );
    expect(scroll.overflowY).to.equal("visible");
    expect(scroll.paddingTop).to.equal("0px");

    const slotted = (await fixture(
      html`<lr-chat-viewport style="block-size:120px"
        >${row("only")}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await slotted.updateComplete;
    await nextFrame();
    const slottedScroll = getComputedStyle(
      slotted.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement
    );
    expect(slottedScroll.overflowY).to.equal("auto");
    expect(parseFloat(slottedScroll.paddingTop)).to.be.greaterThan(0);
  });

  it("removes the dead wrapper tab stop while the virtual list owns scrolling and focus", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    const scroll = el.shadowRoot!.querySelector('[part="scroll"]')!;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    expect(scroll.hasAttribute("tabindex")).to.be.false;
    expect(
      list.shadowRoot!.querySelector('[part="base"]')!.getAttribute("tabindex")
    ).to.equal("0");
  });

  it("ignores scroll events bubbling from a nested consumer list", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    const owned = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const nested = document.createElement("lr-virtual-list");
    owned.append(nested);
    (el as unknown as { pendingUserIntent: boolean }).pendingUserIntent = true;

    nested.dispatchEvent(
      new CustomEvent("lr-virtual-scroll", {
        detail: { scrollTop: 0, viewportHeight: 0 },
        bubbles: true,
        composed: true,
      })
    );

    expect(el.follow).to.be.true;
    expect((el as unknown as { pendingUserIntent: boolean }).pendingUserIntent)
      .to.be.true;
  });

  it("moves focus from a controlled-away jump pill to the virtual list actual focus owner", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const pill = el.shadowRoot!.querySelector(
      '[part="jump-pill"]'
    ) as HTMLButtonElement;

    pill.focus();
    el.follow = true;
    await el.updateComplete;

    expect(list.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "base"
    );
  });

  it("sizes the slotted list to the full bounded viewport with no consumer CSS", async () => {
    const wrapper = await fixture(
      unsizedVirtualFixtureMarkup(
        60,
        "block-size:700px; display:flex; flex-direction:column;"
      )
    );
    const el = wrapper.querySelector("lr-chat-viewport") as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getBoundingClientRect().height).to.be.closeTo(700, 1);
    expect(base.scrollHeight).to.be.greaterThan(base.clientHeight);
  });

  it("does not collapse the slotted list to zero height in an auto-height container", async () => {
    const wrapper = await fixture(
      unsizedVirtualFixtureMarkup(60, "display:flex; flex-direction:column;")
    );
    const el = wrapper.querySelector("lr-chat-viewport") as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getBoundingClientRect().height).to.be.greaterThan(0);
  });

  it("lets a consumer-set --lr-virtual-list-height keep winning", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getBoundingClientRect().height).to.be.closeTo(120, 1);
  });

  it("detects a single slotted lr-virtual-list and defers scrolling to it", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    el.follow = false;
    await el.updateComplete;
    base.scrollTop = 0;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();

    el.scrollToBottom({ behavior: "auto" });
    await nextFrame();
    expect(base.scrollTop).to.be.greaterThan(0);
  });

  it("re-engages follow once the visible range reaches the last item", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    base.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    base.scrollTop = 0;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    expect(el.follow).to.be.false;

    const eventPromise = oneEvent(el, "lr-follow-change");
    base.scrollTop = base.scrollHeight - base.clientHeight;
    base.dispatchEvent(new Event("scroll"));
    const ev = await eventPromise;
    expect(ev.detail).to.deep.equal({ following: true });
  });

  it("does not misattribute a later append as user-caused after a wheel gesture that changed no visible range settles", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    // A wheel-down gesture at the bottom that moves nothing: no scroll event follows, so nothing
    // ever consumes the pending user-intent flag it set -- it must expire on its own instead.
    base.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    // Longer than the frame-based expiry markUserIntent() schedules, well under any realistic gap
    // to an unrelated later event.
    await nextFrame();
    await nextFrame();

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    // A later, unrelated scroll away from the bottom -- never actually user-caused.
    base.scrollTop = 0;
    list.dispatchEvent(new CustomEvent("lr-virtual-scroll", { detail: { scrollTop: 0, viewportHeight: 120 } }));
    expect(
      fired,
      "a stuck pendingUserIntent would misattribute this as a user release"
    ).to.be.false;
    expect(el.follow).to.be.true;
  });

  it("does not misattribute a same-burst streamed append as user-caused after a wheel gesture that changed nothing", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    // A wheel-down gesture at the bottom that moves nothing.
    base.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    // A realistic streamed-token append cadence: far sooner than a wall-clock timeout could ever
    // safely expire on (active token streaming fires scroll events much more often than
    // once every few hundred milliseconds), but well after the gesture's own settle window, so a
    // fix that proactively clears a no-op gesture's intent (rather than waiting out a generous
    // fixed timeout) must not misattribute this.
    // wait-reason: gesture-intent timing: append must land after the gesture settle window but far inside the wall-clock expiry
    await new Promise<void>((r) => setTimeout(r, 50));

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    base.scrollTop = 0;
    list.dispatchEvent(new CustomEvent("lr-virtual-scroll", { detail: { scrollTop: 0, viewportHeight: 120 } }));
    expect(
      fired,
      "a same-burst append must not be misattributed as a user release"
    ).to.be.false;
    expect(el.follow).to.be.true;
  });

  function autoHeightFixture(heights: number[]) {
    return html`
      <lr-chat-viewport style="block-size:120px">
        <lr-virtual-list
          style="--lr-virtual-list-height:120px"
          row-height="auto"
          .items=${heights.map((h, id) => ({ id, h }))}
          .renderItem=${(item: { id: number; h: number }) =>
            html`<div style="block-size:${item.h}px">row ${item.id}</div>`}
          .keyFunction=${(item: { id: number }) => item.id}
        ></lr-virtual-list>
      </lr-chat-viewport>
    `;
  }

  const distanceFromEnd = (base: HTMLElement) =>
    base.scrollHeight - base.scrollTop - base.clientHeight;

  it("follows an appended row and a last row that grows in place", async () => {
    const el = (await fixture(autoHeightFixture(Array(8).fill(40)))) as LyraChatViewport;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    await nextFrame();
    await nextFrame();
    const base = list.scrollContainer!;
    expect(distanceFromEnd(base)).to.be.at.most(1);

    list.items = [...list.items, { id: 8, h: 40 }];
    await waitUntil(() => distanceFromEnd(base) <= 1, "append was not followed");

    const last = list.renderedRows.at(-1)!.querySelector("div")!;
    last.style.blockSize = "300px";
    await waitUntil(
      () => base.scrollHeight > 600 && distanceFromEnd(base) <= 1,
      "growth of the last row was not followed"
    );
    expect(el.follow).to.be.true;
  });

  it("releases follow on a user scroll inside a last row taller than the viewport", async () => {
    const el = (await fixture(autoHeightFixture([40, 40, 400]))) as LyraChatViewport;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    await nextFrame();
    await nextFrame();
    const base = list.scrollContainer!;
    expect(distanceFromEnd(base)).to.be.at.most(1);

    base.dispatchEvent(new WheelEvent("wheel", { bubbles: true, composed: true }));
    base.scrollTop -= 100;
    await waitUntil(() => !el.follow, "follow was not released");
  });

  it('moves jump-button focus to the virtual transcript scroll container', async () => {
    const viewport = await fixture<LyraChatViewport>(virtualFixtureMarkup(20));
    const list = viewport.querySelector('lr-virtual-list')!;
    await list.updateComplete;
    viewport.follow = false;
    await viewport.updateComplete;
    const jump = viewport.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!;
    await focusByKeyboard(jump);
    await sendKeys({ press: 'Enter' });
    await viewport.updateComplete;
    expect(viewport.follow).to.equal(true);
    expect(list.shadowRoot!.activeElement === list.scrollContainer).to.equal(true);
  });

  it("counts and scrolls a list fed through source", async () => {
    const el = (await fixture(html`
      <lr-chat-viewport style="block-size:120px" unread-start-index="45">
        <lr-virtual-list
          style="--lr-virtual-list-height:120px"
          row-height="40"
          .source=${{ count: 50, itemAt: (i: number) => i }}
          .renderItem=${(item: unknown) => html`row ${item}`}
        ></lr-virtual-list>
      </lr-chat-viewport>
    `)) as LyraChatViewport;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    await nextFrame();
    const base = list.scrollContainer!;
    expect(distanceFromEnd(base)).to.be.at.most(1);

    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent).to.contain("5");
    base.scrollTop = 0;
    expect(el.scrollToUnread({ behavior: "auto" })).to.be.true;
  });

  it("scrollToUnread() defers to the slotted list, returning false when the index is out of range", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    el.unreadStartIndex = 15;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.scrollTop = 0;

    const result = el.scrollToUnread({ behavior: "auto" });
    await nextFrame();
    expect(result).to.be.true;
    expect(base.scrollTop).to.be.greaterThan(0);

    el.unreadStartIndex = 100;
    await el.updateComplete;
    expect(el.scrollToUnread()).to.be.false;
  });
});

it("clears an interrupted scrollbar drag across disconnect and reconnect", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport style="block-size:100px"
      >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
    >`
  )) as LyraChatViewport;
  const scroll = el.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement;
  dispatchScrollbarPointerDown(scroll);
  expect(
    (el as unknown as { scrollbarDragActive: boolean }).scrollbarDragActive
  ).to.be.true;

  el.remove();
  document.body.append(el);
  await el.updateComplete;
  expect(
    (el as unknown as { scrollbarDragActive: boolean }).scrollbarDragActive
  ).to.be.false;

  let fired = false;
  el.addEventListener("lr-follow-change", () => (fired = true));
  scroll.scrollTop = 0;
  scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
  expect(fired).to.be.false;
  expect(el.follow).to.be.true;
});

it("is accessible in slotted mode with an unread divider and a released follow", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport
      style="block-size:100px"
      unread-start-index="1"
      follow="false"
      >${row("m0")}${row("m1")}${row("m2")}</lr-chat-viewport
    >`
  )) as LyraChatViewport;
  el.follow = false;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("is accessible populated with real chat messages, an unread divider, and a failed message", async () => {
  // Populated-state axe check: a realistic chat surface — actual `<lr-chat-message>`
  // children (with timestamps, a failed status, and its retry button) plus the unread
  // divider — renders a11y surface that plain placeholder rows never exercise. axe
  // traverses into each message's shadow root, so this covers the composed tree. Assert
  // the populated markers rendered before running axe.
  const el = (await fixture(
    html`<lr-chat-viewport
      style="block-size:120px"
      unread-start-index="1"
      follow="false"
    >
      <lr-chat-message
        message-role="user"
        .timestamp=${new Date("2024-05-01T10:00:00Z")}
        >Hello there</lr-chat-message
      >
      <lr-chat-message
        message-role="assistant"
        .timestamp=${new Date("2024-05-01T10:00:05Z")}
        >Hi! How can I help?</lr-chat-message
      >
      <lr-chat-message message-role="user" status="failed"
        >Did this send?</lr-chat-message
      >
    </lr-chat-viewport>`
  )) as LyraChatViewport;
  el.follow = false;
  await el.updateComplete;
  await nextFrame();
  expect(
    [...el.querySelectorAll('lr-chat-message')].map((message) =>
      message.getAttribute('message-role')
    )
  ).to.deep.equal(['user', 'assistant', 'user']);
  expect(el.shadowRoot!.querySelector('[part="unread-divider"]')).to.exist;
  const failed = el.querySelector('lr-chat-message[status="failed"]')!;
  expect(failed.shadowRoot!.querySelector('[part="retry-button"]')).to.exist;
  await expect(el).to.be.accessible();
});

it('releases follow for real keyboard scrolling even when native motion starts after several frames', async () => {
  for (const key of ['Home', 'PageUp', 'ArrowUp']) {
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:240px" .bottomThreshold=${key === 'ArrowUp' ? 0 : 24}>${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}</lr-chat-viewport>`);
    const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
    await waitUntil(() => scroll.scrollTop > 2000, 'Initial transcript is scrolled to its end');
    await focusByKeyboard(scroll);
    const initial = scroll.scrollTop;
    await sendKeys({ press: key });
    await waitUntil(() => !el.follow, `${key} releases following after native scrolling`, { timeout: 5000 });
    expect(scroll.scrollTop).to.be.lessThan(initial);
    if (key === 'Home') {
      await waitUntil(() => scroll.scrollTop <= 1, 'Home reaches the beginning', { timeout: 5000 });
      const message = document.createElement('div');
      message.textContent = 'A new streamed message';
      el.append(message);
      await nextFrame();
      expect(scroll.scrollTop).to.be.at.most(1);
      expect(el.follow).to.equal(false);
    }
  }
});

it('clears completed short keyboard scroll intent before a later programmatic scroll', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:240px" .bottomThreshold=${200}>${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}</lr-chat-viewport>`);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  await focusByKeyboard(scroll);
  await nextFrame();
  const initial = scroll.scrollTop;
  const settled = oneEvent(scroll, 'scrollend');
  await sendKeys({ press: 'ArrowUp' });
  await settled;
  // Native listeners may queue their settlement check after oneEvent resolves.
  await nextFrame();
  await nextFrame();
  expect(scroll.scrollTop).to.be.lessThan(initial);
  expect(el.follow).to.equal(true);
  scroll.scrollTop = 0;
  await nextFrame();
  expect(el.follow).to.equal(true);
});

it('releases follow when PageUp scrolls the transcript from a focused nested action', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:240px">${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}<button>Review generated answer</button></lr-chat-viewport>`);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  await focusByKeyboard(el.querySelector('button')!);
  await sendKeys({ press: 'PageUp' });
  await waitUntil(() => !el.follow, 'Nested action PageUp releases following', { timeout: 5000 });
});

it('does not retain synthetic or modified keyboard intent for later unrelated scrolling', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:240px">${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}</lr-chat-viewport>`);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  for (const altKey of [false, true]) {
    el.scrollToBottom({ behavior: 'auto' });
    await nextFrame();
    scroll.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', altKey, bubbles: true, composed: true }));
    await nextFrame();
    await nextFrame();
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event('scroll'));
    expect(el.follow).to.equal(true);
  }
});

it('ignores prevented keyboard scrolling and Home inside an editing control', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:240px">${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}<input aria-label="Message draft" value="Draft text"></lr-chat-viewport>`);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  await focusByKeyboard(scroll);
  const prevent = (event: Event) => event.preventDefault();
  el.addEventListener('keydown', prevent);
  await sendKeys({ press: 'Home' });
  el.removeEventListener('keydown', prevent);
  scroll.scrollTop = 0;
  scroll.dispatchEvent(new Event('scroll'));
  expect(el.follow).to.equal(true);
  el.scrollToBottom({ behavior: 'auto' });
  await nextFrame();
  const input = el.querySelector('input')!;
  await focusByKeyboard(input);
  await sendKeys({ press: 'Home' });
  scroll.scrollTop = 0;
  scroll.dispatchEvent(new Event('scroll'));
  expect(el.follow).to.equal(true);
});

// -- Keyboard scroll gestures count as user intent ---------------------------

it("treats PageUp/ArrowUp/Home/Shift+Space as a user scroll gesture, and ignores other keys", async () => {
  for (const key of ["PageUp", "ArrowUp", "Home", " "]) {
    const el = (await fixture(
      html`<lr-chat-viewport></lr-chat-viewport>`
    )) as LyraChatViewport;
    await el.updateComplete;
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    scroll.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, shiftKey: key === " " }));
    expect(
      (el as unknown as { pendingUserIntent: boolean }).pendingUserIntent,
      `${key} marks user intent, the same as a wheel or touchmove gesture`
    ).to.be.true;
  }

  const el = (await fixture(
    html`<lr-chat-viewport></lr-chat-viewport>`
  )) as LyraChatViewport;
  await el.updateComplete;
  const scroll = el.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement;
  for (const key of ["PageDown", "ArrowDown", "End", "a", " "]) {
    scroll.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    expect(
      (el as unknown as { pendingUserIntent: boolean }).pendingUserIntent,
      `${key} is not a scroll-back gesture`
    ).to.be.false;
  }
});

it("registers its wheel and touchmove intent listeners as passive", async () => {
  const passive: Record<string, unknown> = {};
  const original = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ) {
    if ((type === "wheel" || type === "touchmove") && (this as Element).getAttribute?.("part") === "scroll") {
      passive[type] = typeof options === "object" ? options.passive : undefined;
    }
    return original.call(this, type, listener, options);
  };
  try {
    await fixture(html`<lr-chat-viewport></lr-chat-viewport>`);
  } finally {
    EventTarget.prototype.addEventListener = original;
  }
  expect(passive).to.deep.equal({ wheel: true, touchmove: true });
});

async function engineAnchorsScroll(): Promise<boolean> {
  const box = await fixture<HTMLElement>(
    html`<div style="block-size:50px;overflow:auto"><div style="block-size:200px"></div></div>`
  );
  box.scrollTop = 100;
  const inserted = document.createElement("div");
  inserted.style.blockSize = "30px";
  box.prepend(inserted);
  await nextFrame();
  return box.scrollTop > 100;
}

it("keeps the reading position when content above it grows while follow is released", async function () {
  if (!(await engineAnchorsScroll())) this.skip();
  const el = (await fixture(
    html`<lr-chat-viewport style="block-size:200px"
      >${Array.from({ length: 20 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
    >`
  )) as LyraChatViewport;
  await nextFrame();
  const scroll = el.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement;
  scroll.dispatchEvent(new WheelEvent("wheel", { bubbles: true, composed: true }));
  scroll.scrollTop = 300;
  await waitUntil(() => !el.follow, "follow was not released");
  const reading = el.children[10] as HTMLElement;
  const before = reading.getBoundingClientRect().top;

  const older = document.createElement("div");
  older.style.blockSize = "120px";
  el.prepend(older);
  await nextFrame();
  expect(Math.abs(reading.getBoundingClientRect().top - before)).to.be.at.most(1);
});

it("paints the themed focus ring on the keyboard-focused transcript", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport data-lr-theme-scope style="--lr-focus-ring-color: rgb(1, 2, 3)"
      >${row("m0")}</lr-chat-viewport
    >`
  )) as LyraChatViewport;
  const scroll = el.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement;
  await focusByKeyboard(scroll);
  expect(getComputedStyle(scroll).outlineColor).to.equal("rgb(1, 2, 3)");
});

it("reuses the flattened message list between reads and refreshes it on slotchange", async () => {
  const el = (await fixture(
    html`<lr-chat-viewport><div>a</div><div>b</div></lr-chat-viewport>`
  )) as LyraChatViewport;
  await el.updateComplete;
  const internals = el as unknown as { totalCount: number };
  const slot = el.shadowRoot!.querySelector('[part="content"] > slot') as HTMLSlotElement;
  let calls = 0;
  const original = slot.assignedElements.bind(slot);
  slot.assignedElements = ((options?: AssignedNodesOptions) => {
    calls += 1;
    return original(options);
  }) as typeof slot.assignedElements;
  const reads = [internals.totalCount, internals.totalCount, internals.totalCount];
  expect(reads).to.deep.equal([2, 2, 2]);
  expect(calls, "three reads rebuild the list at most once").to.be.at.most(1);
  el.append(document.createElement("div"));
  await waitUntil(() => internals.totalCount === 3);
});

it("resolves a host aria-describedby onto its log owner", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="host-hint">Help text</p>
    <lr-chat-viewport aria-describedby="host-hint"></lr-chat-viewport>
  </div>`);
  const host = wrapper.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>("lr-chat-viewport")!;
  await host.updateComplete;
  const owner = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part="scroll"][role="log"]')!;
  const ids = (): string[] =>
    Reflect.has(owner(), "ariaDescribedByElements")
      ? Array.from(owner().ariaDescribedByElements ?? []).map((node) => node.id)
      : owner().getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
  await waitUntil(() => ids().includes("host-hint"), "the host description reaches the role owner");
  host.removeAttribute("aria-describedby");
  await waitUntil(() => !ids().includes("host-hint"), "removing it clears the owner");
});

it('emits follow changes for user scrolling and a jump, never for direct writes or scrollToBottom()', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:100px"
    >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport>`);
  await nextFrame();
  const changes: boolean[] = [];
  el.addEventListener('lr-follow-change', (event) => changes.push((event as CustomEvent<{ following: boolean }>).detail.following));

  el.follow = false;
  await el.updateComplete;
  el.scrollToBottom({ behavior: 'auto' });
  await el.updateComplete;
  expect(el.follow).to.equal(true);
  expect(changes).to.deep.equal([]);

  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  scroll.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
  scroll.scrollTop = 0;
  scroll.dispatchEvent(new Event('scroll'));
  await el.updateComplete;
  expect(changes).to.deep.equal([false]);

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!.click();
  await el.updateComplete;
  expect(changes).to.deep.equal([false, true]);
});

it('keeps slotted messages usable when a resize observer rejects its target', async () => {
  const Original = window.ResizeObserver;
  try {
    window.ResizeObserver = class extends Original {
      override observe(): void { throw new Error('unavailable geometry'); }
    };
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport><p>First</p></lr-chat-viewport>`);
    expect(el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!.assignedElements().map(node => node.textContent)).to.deep.equal(['First']);
  } finally {
    window.ResizeObserver = Original;
  }
});

it('leaves a late virtual spacer unobserved after switching to ordinary messages', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport .follow=${false}></lr-chat-viewport>`);
  let finish!: () => void;
  const updateComplete = new Promise<void>(resolve => { finish = resolve; });
  const container = document.createElement('div');
  const spacer = container.appendChild(document.createElement('div'));
  spacer.setAttribute('part', 'spacer');
  const adapter = Object.assign(document.createElement('div'), {
    scrollContainer: container, scrollToIndex() {}, updateComplete,
  });
  let watched = false;
  const original = MutationObserver.prototype.observe;
  MutationObserver.prototype.observe = function (target, options) {
    if (target === spacer) watched = true;
    original.call(this, target, options);
  };
  try {
    el.replaceChildren(adapter);
    await nextFrame();
    const message = document.createElement('p');
    message.textContent = 'Current message';
    el.replaceChildren(message);
    await nextFrame();
    finish();
    await nextFrame();
    expect(watched).to.equal(false);
    expect(el.textContent?.trim()).to.equal('Current message');
  } finally {
    finish();
    MutationObserver.prototype.observe = original;
  }
});

it('names the log with the localized default for a whitespace-only label', async () => {
  const el = (await fixture(html`<lr-chat-viewport label="   "></lr-chat-viewport>`)) as LyraChatViewport;
  expect(el.shadowRoot!.querySelector('[role="log"]')!.getAttribute('aria-label')).to.equal('Conversation');
});

it('lets a nested overflowing region own the transcript scroll keys', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:240px">
    ${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}
    <section tabindex="0" aria-label="Message detail" style="block-size:80px;overflow:auto">
      <div style="block-size:300px">Long message detail</div>
    </section>
  </lr-chat-viewport>`);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  const detail = el.querySelector('section')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  expect(detail.scrollHeight).to.be.greaterThan(detail.clientHeight);
  await focusByKeyboard(detail);
  detail.scrollTop = detail.scrollHeight;
  const start = detail.scrollTop;
  detail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
  // A concurrent scroll to a message is programmatic and must not consume this key.
  scroll.scrollTop = 0;
  scroll.dispatchEvent(new Event('scroll'));
  expect(el.follow).to.equal(true);
  expect(detail.scrollTop).to.equal(start);
});

it('sizes any duck-typed virtual list to 100% regardless of tag prefix', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size: 320px"></lr-chat-viewport>`);
  const customList = Object.assign(document.createElement('div'), {
    scrollContainer: document.createElement('div'),
    scrollToIndex() {},
    items: [],
    updateComplete: Promise.resolve(true),
  });
  el.append(customList);
  await nextFrame();
  await el.updateComplete;
  expect(getComputedStyle(customList).getPropertyValue('--lr-virtual-list-height').trim()).to.equal('100%');
  expect(Math.round(customList.getBoundingClientRect().height)).to.equal(320);
});

it('detects scrollbar drag inside a slotted virtual list and releases follow', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size: 200px">
      <lr-virtual-list></lr-virtual-list>
    </lr-chat-viewport>
  `);
  const list = el.querySelector<LyraVirtualList>('lr-virtual-list')!;
  list.items = Array.from({ length: 80 }, (_, index) => `Row ${index}`);
  list.renderItem = (item) => html`<div style="block-size: 40px">${item}</div>`;
  await list.updateComplete;
  await el.updateComplete;
  await nextFrame();

  const scroller = list.scrollContainer!;
  await waitUntil(() => scroller.scrollHeight > scroller.clientHeight, 'virtual list overflows');
  scroller.scrollTop = scroller.scrollHeight;
  await nextFrame();
  expect(el.follow).to.equal(true);

  dispatchScrollbarPointerDown(scroller);
  expect((el as unknown as { scrollbarDragActive: boolean }).scrollbarDragActive).to.equal(true);
  scroller.scrollTop = 0;
  list.dispatchEvent(new CustomEvent('lr-virtual-scroll', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.follow).to.equal(false);
  window.dispatchEvent(new PointerEvent('pointerup'));
});

it('computes unread offset synchronously in scrollToUnread before updateComplete', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size: 160px">
      ${Array.from({ length: 20 }, (_, index) => row(`Message ${index}`, 40))}
    </lr-chat-viewport>
  `);
  await el.updateComplete;
  await nextFrame();
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;

  el.unreadStartIndex = 5;
  expect(el.scrollToUnread({ behavior: 'auto' })).to.equal(true);
  expect(scroll.scrollTop).to.be.greaterThan(150);

  el.unreadStartIndex = 999;
  expect(el.scrollToUnread({ behavior: 'auto' })).to.equal(false);
});

it('handles a duck-typed virtual list with undefined source/items and missing or rejecting updateComplete', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size: 200px"></lr-chat-viewport>`);
  const brokenList = Object.assign(document.createElement('div'), {
    scrollContainer: document.createElement('div'),
    scrollToIndex() {},
    updateComplete: Promise.reject(new Error('list init failed')),
  });
  expect(() => el.append(brokenList)).to.not.throw();
  await nextFrame();
  await el.updateComplete;
  expect(el.scrollToUnread()).to.equal(false);
});

it('announces a custom element projected through a forwarding slot once its updateComplete settles', async () => {
  const tagName = 'x-forwarded-chat-viewport-msg';
  if (!customElements.get(tagName)) {
    customElements.define(tagName, class extends HTMLElement {});
  }
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const shadow = host.attachShadow({ mode: 'open' });
  const viewport = document.createElement('lr-chat-viewport') as LyraChatViewport;
  viewport.live = 'polite';
  const forwardSlot = document.createElement('slot');
  viewport.append(forwardSlot);
  shadow.append(viewport);
  await viewport.updateComplete;
  await nextFrame();

  const beforeCount = sinkTexts('polite').length;
  let resolveRender!: () => void;
  const deferred = Object.assign(document.createElement(tagName), {
    updateComplete: new Promise<void>((resolve) => {
      resolveRender = resolve;
    }),
  });
  host.append(deferred);
  await nextFrame();
  deferred.textContent = 'Forwarded message settled';
  resolveRender();
  await waitUntil(() => sinkTexts('polite').length > beforeCount, 'forwarded custom element announced');
  expect(sinkTexts('polite').at(-1)).to.equal('Forwarded message settled');

  // An invalid hyphenated tag name (reserved `font-face`) must fail quietly instead of rejecting unhandled.
  host.append(document.createElement('font-face'));
  await nextFrame();
});

it('caps live-settle polling for empty non-busy nodes and leaves no lingering timers', async () => {
  const el = await fixture<LyraChatViewport>(
    html`<lr-chat-viewport live="polite" live-settle="50"></lr-chat-viewport>`,
  );
  const internals = el as unknown as {
    settlingNodes: Map<Node, unknown>;
    sampleSettlingNode(node: Node): void;
  };
  let sampleCalls = 0;
  const originalSample = internals.sampleSettlingNode.bind(el);
  internals.sampleSettlingNode = (node: Node) => {
    sampleCalls += 1;
    originalSample(node);
  };

  const ariaHidden = document.createElement('div');
  ariaHidden.setAttribute('aria-hidden', 'true');
  ariaHidden.textContent = 'Hidden from assistive tech';
  const hidden = document.createElement('div');
  hidden.hidden = true;
  hidden.textContent = 'Hidden element';
  const whitespace = document.createTextNode('   \n\t  ');
  el.append(ariaHidden, hidden, whitespace);

  await waitUntil(() => sampleCalls > 0, 'live-settle polling started');
  await waitUntil(() => internals.settlingNodes.size === 0, 'empty non-busy settling nodes drained', {
    timeout: 3000,
  });
  const settledCalls = sampleCalls;
  // wait-reason: confirm no lingering live-settle timer fires after settlingNodes drains
  await new Promise<void>((resolve) => setTimeout(resolve, 120));
  expect(sampleCalls).to.equal(settledCalls);
  expect(internals.settlingNodes.size).to.equal(0);
  expect(sinkTexts('polite')).to.deep.equal([]);
});

it('keeps scrollToUnread positioned at the unread divider while follow is true', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size: 160px">
      ${Array.from({ length: 20 }, (_, index) => row(`Message ${index}`, 40))}
    </lr-chat-viewport>
  `);
  await el.updateComplete;
  await nextFrame();
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  expect(el.follow).to.equal(true);
  expect(scroll.scrollTop).to.be.greaterThan(500);

  el.unreadStartIndex = 5;
  expect(el.scrollToUnread({ behavior: 'auto' })).to.equal(true);
  const dividerTop = scroll.scrollTop;
  expect(dividerTop).to.be.closeTo(200, 1);

  await el.updateComplete;
  await nextFrame();
  expect(scroll.scrollTop).to.be.closeTo(dividerTop, 1);
});

it('normalizes performScrollToEnd to instant under prefers-reduced-motion and data-lr-motion="reduce"', async () => {
  const collectEndBehaviors = async (template: ReturnType<typeof html>): Promise<Array<ScrollBehavior | undefined>> => {
    const root = await fixture<HTMLElement>(template);
    const el = root.querySelector<LyraChatViewport>('lr-chat-viewport')!;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
    const originalScrollTo = scroll.scrollTo;
    const behaviors: Array<ScrollBehavior | undefined> = [];
    scroll.scrollTo = ((options?: ScrollToOptions | number, y?: number) => {
      if (typeof options === 'object' && options !== null) {
        behaviors.push(options.behavior);
        Reflect.apply(originalScrollTo, scroll, [options]);
      } else if (typeof options === 'number' && typeof y === 'number') {
        originalScrollTo.call(scroll, options, y);
      }
    }) as typeof scroll.scrollTo;
    try {
      const extra = document.createElement('div');
      extra.style.blockSize = '40px';
      extra.textContent = 'Appended';
      el.append(extra);
      await nextFrame();
      el.scrollToBottom({ behavior: 'smooth' });
      return behaviors;
    } finally {
      Reflect.deleteProperty(scroll, 'scrollTo');
    }
  };

  await setReducedMotion('reduce');
  try {
    const mediaBehaviors = await collectEndBehaviors(html`
      <div>
        <lr-chat-viewport style="block-size:100px">
          ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
        </lr-chat-viewport>
      </div>
    `);
    expect(mediaBehaviors.length).to.be.at.least(2);
    expect(mediaBehaviors.every((behavior) => behavior === 'instant')).to.equal(true);
  } finally {
    await setReducedMotion('no-preference');
  }

  const attrBehaviors = await collectEndBehaviors(html`
    <div data-lr-motion="reduce">
      <lr-chat-viewport style="block-size:100px">
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    </div>
  `);
  expect(attrBehaviors.length).to.be.at.least(2);
  expect(attrBehaviors.every((behavior) => behavior === 'instant')).to.equal(true);
});

it('ignores IME keyCode 229 on ArrowUp and Home without marking scroll intent', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size:240px">
      ${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}
    </lr-chat-viewport>
  `);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  for (const key of ['ArrowUp', 'Home']) {
    el.scrollToBottom({ behavior: 'auto' });
    await nextFrame();
    const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true });
    Object.defineProperty(event, 'keyCode', { value: 229 });
    scroll.dispatchEvent(event);
    expect((el as unknown as { pendingUserIntent: boolean }).pendingUserIntent).to.equal(false);
    expect((el as unknown as { keyboardScrollIntent?: unknown }).keyboardScrollIntent).to.equal(undefined);
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event('scroll'));
    expect(el.follow).to.equal(true);
  }
});

it('settles a short upward keyboard scroll inside bottomThreshold without scrollend', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size:240px" .bottomThreshold=${200}>
      ${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}
    </lr-chat-viewport>
  `);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  await focusByKeyboard(scroll);
  await nextFrame();
  const initial = scroll.scrollTop;
  const blockScrollEnd = (event: Event): void => {
    event.stopImmediatePropagation();
  };
  scroll.addEventListener('scrollend', blockScrollEnd);
  try {
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => scroll.scrollTop < initial, 'ArrowUp moved upward inside bottomThreshold');
    expect(el.follow).to.equal(true);
    await waitUntil(
      () => (el as unknown as { keyboardScrollIntent?: unknown }).keyboardScrollIntent === undefined,
      'keyboard scroll intent settles via quiet-scroll fallback without scrollend',
      { timeout: 2000 },
    );
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event('scroll'));
    await nextFrame();
    expect(el.follow).to.equal(true);
  } finally {
    scroll.removeEventListener('scrollend', blockScrollEnd);
  }
});

it('settles a keyboard scroll that returns to its start while it is being confirmed', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size:240px" .bottomThreshold=${200}>
      ${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}
    </lr-chat-viewport>
  `);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  await focusByKeyboard(scroll);
  await nextFrame();
  const initial = scroll.scrollTop;
  const blockScrollEnd = (event: Event): void => {
    event.stopImmediatePropagation();
  };
  scroll.addEventListener('scrollend', blockScrollEnd);
  // Restore the position in the same task as the 200ms quiet timer, after it starts confirming.
  const originalSetTimeout = window.setTimeout;
  let restored = false;
  window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
    originalSetTimeout((...values: unknown[]) => {
      if (typeof handler === 'function') (handler as (...callArgs: unknown[]) => void)(...values);
      if (delay !== 200 || restored || scroll.scrollTop >= initial) return;
      restored = true;
      scroll.scrollTop = initial;
    }, delay, ...args)) as typeof window.setTimeout;
  try {
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => restored, 'the quiet timer ran after an upward move', { timeout: 2000 });
    expect(scroll.scrollTop).to.equal(initial);
    for (let frame = 0; frame < 6; frame += 1) await nextFrame();
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event('scroll'));
    await nextFrame();
    expect(el.follow, 'a later programmatic scroll is not attributed to the key').to.equal(true);
  } finally {
    window.setTimeout = originalSetTimeout;
    scroll.removeEventListener('scrollend', blockScrollEnd);
  }
});

it('does not attribute a scrollbar drag that follows an arrow key to the key', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size:240px" .bottomThreshold=${200}>
      ${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}
    </lr-chat-viewport>
  `);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  await focusByKeyboard(scroll);
  await nextFrame();
  const initial = scroll.scrollTop;
  await sendKeys({ press: 'ArrowUp' });
  await waitUntil(() => scroll.scrollTop < initial, 'ArrowUp moved upward inside bottomThreshold');
  dispatchScrollbarPointerDown(scroll);
  for (const offset of [60, 100]) {
    scroll.scrollTop = initial - offset;
    scroll.dispatchEvent(new Event('scroll'));
  }
  expect(el.follow, 'the drag stays inside bottomThreshold').to.equal(true);
  window.dispatchEvent(new PointerEvent('pointerup', { button: 0, pointerId: 1, bubbles: true }));
  scroll.scrollTop = 0;
  scroll.dispatchEvent(new Event('scroll'));
  await nextFrame();
  expect(el.follow, 'a programmatic scroll after the drag keeps following').to.equal(true);

  // The drag itself is still a user gesture once it leaves the threshold.
  el.scrollToBottom({ behavior: 'auto' });
  await nextFrame();
  dispatchScrollbarPointerDown(scroll);
  scroll.scrollTop = 0;
  scroll.dispatchEvent(new Event('scroll'));
  expect(el.follow).to.equal(false);
});

it('clears active scrollbar drag listeners and keyboard scroll intent on adoptedCallback', async () => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size:240px" .bottomThreshold=${200}>
      ${Array.from({ length: 60 }, (_, index) => row(`Message ${index}`))}
    </lr-chat-viewport>
  `);
  const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
  await waitUntil(() => scroll.scrollTop > 2000);
  const internals = el as unknown as {
    scrollbarDragActive: boolean;
    scrollbarDragRelease?: () => void;
    keyboardScrollIntent?: unknown;
  };
  await focusByKeyboard(scroll);
  const blockScrollEnd = (event: Event): void => {
    event.stopImmediatePropagation();
  };
  scroll.addEventListener('scrollend', blockScrollEnd);
  try {
    // A key pressed during a drag keeps both gestures live; the reverse order ends the key's.
    dispatchScrollbarPointerDown(scroll);
    await sendKeys({ press: 'ArrowUp' });
    expect(internals.scrollbarDragActive).to.equal(true);
    expect(internals.scrollbarDragRelease !== undefined).to.equal(true);
    expect(internals.keyboardScrollIntent !== undefined).to.equal(true);
    el.adoptedCallback();
    expect(internals.scrollbarDragActive).to.equal(false);
    expect(internals.scrollbarDragRelease).to.equal(undefined);
    expect(internals.keyboardScrollIntent).to.equal(undefined);
  } finally {
    scroll.removeEventListener('scrollend', blockScrollEnd);
  }
});

it('renders no break-shaped template whitespace under inherited white-space: pre-wrap', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"
    ><lr-chat-viewport style="block-size:120px" unread-start-index="1" follow="false"
      >${row('m0')}${row('m1')}${row('m2')}</lr-chat-viewport
  ></div>`);
  const el = wrapper.querySelector<LyraChatViewport>('lr-chat-viewport')!;
  await el.updateComplete;
  await nextFrame();
  expect(el.shadowRoot!.querySelector('[part="unread-divider"]') !== null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="jump-pill"]') !== null).to.equal(true);
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});
