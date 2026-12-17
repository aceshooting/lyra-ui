import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-button.js';
import type { LyraButton } from './button.class.js';

it("makes a loading anchor busy and fully inoperable", async () => {
  const el = (await fixture(
    html`<lr-button href="https://example.com" loading>Save</lr-button>`
  )) as LyraButton;
  const anchor = el.shadowRoot!.querySelector(
    'a[part~="base"]'
  ) as HTMLAnchorElement;
  let clicks = 0;
  anchor.addEventListener("click", (event) => {
    clicks++;
    event.preventDefault();
  });

  expect(anchor.hasAttribute("href")).to.be.false;
  expect(anchor.getAttribute("aria-disabled")).to.equal("true");
  expect(anchor.getAttribute("aria-busy")).to.equal("true");
  // No `tabindex`: an href-less anchor is then genuinely unfocusable (a `tabindex="-1"` would
  // make it pointer- and script-focusable).
  expect(anchor.hasAttribute("tabindex")).to.be.false;
  anchor.focus();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.click();
  expect(clicks).to.equal(0);
});

it("tracks slotted end content through slotchange", async () => {
  const el = (await fixture(html`
    <lr-button>Save<span slot="end">&rarr;</span></lr-button>
  `)) as LyraButton;
  await el.updateComplete;
  const end = el.shadowRoot!.querySelector<HTMLElement>('[part~="end"]')!;
  expect(end.hidden).to.be.false;
  el.querySelector('[slot="end"]')!.remove();
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await el.updateComplete;
  expect(end.hidden).to.be.true;
});

it("exposes the native validation surface of its form association", async () => {
  const form = (await fixture(html`
    <form>
      <label id="send-label" for="send">Send</label>
      <lr-button id="send" name="action" value="send" type="submit"
        >Send</lr-button
      >
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-button") as LyraButton;
  expect(el.form === form).to.equal(true);
  expect(el.getForm() === form).to.equal(true);
  expect(el.willValidate).to.equal(true);
  expect(el.validity.valid).to.equal(true);
  expect(el.validationMessage).to.equal("");
  expect([...el.labels].map((node) => (node as Element).id)).to.deep.equal([
    "send-label",
  ]);
});

it('tracks a late external label\'s text and releases it after reassociation', async () => {
  const container = (await fixture(html`
    <div><lr-button id="late-button">Send</lr-button></div>
  `)) as HTMLDivElement;
  const el = container.querySelector('lr-button') as LyraButton;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const label = document.createElement('label');
  label.htmlFor = el.id;
  label.textContent = 'Late label';
  container.prepend(label);
  // The first label a page ever gains after connect may wait for the association observer chunk.
  await waitUntil(() => base.getAttribute('aria-label') === 'Late label', 'the late label names the button');

  label.textContent = 'Updated label';
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(base.getAttribute('aria-label')).to.equal('Updated label');

  label.htmlFor = 'another-button';
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(base.hasAttribute('aria-label')).to.equal(false);
});

it('retains generic label support when a full form control loads after the lean button entry', async () => {
  await import('../../lr-input.js');
  const container = (await fixture(html`
    <div>
      <label for="later-generic-control">Loaded later</label>
      <lr-input id="later-generic-control"></lr-input>
    </div>
  `)) as HTMLDivElement;
  const control = container.querySelector('lr-input') as HTMLElement & {
    readonly updateComplete: Promise<unknown>;
  };
  await control.updateComplete;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  const semantic = control.shadowRoot?.querySelector('input');
  expect(semantic?.getAttribute('aria-label') ?? null).to.equal('Loaded later');
});

it('uses captured ElementInternals labels as the authority instead of rediscovering a DOM label', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'labels');
  const nativeGet = descriptor?.get;
  expect(typeof nativeGet).to.equal('function');
  const emptyLabels = document.createElement('div').querySelectorAll('label');
  Object.defineProperty(ElementInternals.prototype, 'labels', {
    ...descriptor,
    configurable: true,
    get() {
      return emptyLabels;
    },
  });
  try {
    const container = (await fixture(html`
      <div>
        <label for="captured-label-button">Ignored fallback label</label>
        <lr-button id="captured-label-button">Send</lr-button>
      </div>
    `)) as HTMLDivElement;
    const el = container.querySelector('lr-button') as LyraButton;
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.hasAttribute('aria-label')).to.equal(false);
  } finally {
    if (descriptor) Object.defineProperty(ElementInternals.prototype, 'labels', descriptor);
  }
});

it('does not claim an implicit label whose first labelable descendant is another control', async () => {
  const label = (await fixture(html`
    <label>Native field <input><lr-button>Send</lr-button></label>
  `)) as HTMLLabelElement;
  const el = label.querySelector('lr-button') as LyraButton;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  await el.updateComplete;
  expect(label.control?.localName).to.equal('input');
  expect(base.hasAttribute('aria-label')).to.equal(false);
});

it('does not re-read every button label for an unrelated root mutation', async () => {
  const container = (await fixture(html`
    <div>
      ${Array.from({ length: 24 }, (_, index) => html`
        <label for=${`indexed-button-${index}`}>Button ${index}</label>
        <lr-button id=${`indexed-button-${index}`}>Action</lr-button>
      `)}
      <p id="unrelated-button-prose">Unrelated prose</p>
    </div>
  `)) as HTMLDivElement;
  const buttons = [...container.querySelectorAll<LyraButton>('lr-button')];
  await Promise.all(buttons.map((button) => button.updateComplete));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  const descriptor = Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'labels');
  const nativeGet = descriptor?.get;
  expect(typeof nativeGet).to.equal('function');
  let reads = 0;
  Object.defineProperty(ElementInternals.prototype, 'labels', {
    ...descriptor,
    configurable: true,
    get(this: ElementInternals) {
      reads++;
      return nativeGet!.call(this) as NodeList;
    },
  });
  try {
    container.querySelector('#unrelated-button-prose')!.textContent = 'Changed prose';
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(reads).to.equal(0);
  } finally {
    if (descriptor) Object.defineProperty(ElementInternals.prototype, 'labels', descriptor);
  }
});

it("bars required validity while disabled, loading, or rendered as a link and restores it", async () => {
  const el = (await fixture(html`
    <lr-button required value="">Submit</lr-button>
  `)) as LyraButton;
  expect(el.validity.valueMissing).to.be.true;

  el.disabled = true;
  expect(el.validity.valid).to.be.true;
  el.disabled = false;
  expect(el.validity.valueMissing).to.be.true;

  el.loading = true;
  await el.updateComplete;
  expect(el.validity.valid).to.be.true;
  el.loading = false;
  await el.updateComplete;
  expect(el.validity.valueMissing).to.be.true;

  el.href = "https://example.com";
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("a")).to.exist;
  expect(el.validity.valid).to.be.true;
  el.href = undefined;
  await el.updateComplete;
  expect(el.validity.valueMissing).to.be.true;
});

it("retains consumer custom validity while validation is barred and restores it afterward", async () => {
  const el = (await fixture(html`<lr-button>Submit</lr-button>`)) as LyraButton;
  el.setCustomValidity("Approval required");
  expect(el.validity.customError).to.be.true;
  el.loading = true;
  await el.updateComplete;
  expect(el.validity.valid).to.be.true;
  el.loading = false;
  await el.updateComplete;
  expect(el.validity.customError).to.be.true;
  expect(el.validationMessage).to.equal("Approval required");
});

it("contains unbroken labels and end adornments in a 320px LTR or RTL allocation", async () => {
  const unbroken = "LocalizedButtonLabel".repeat(48);
  const adornment = "EndAdornment".repeat(48);
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        dir=${direction}
        style="inline-size: 320px; max-inline-size: 320px; overflow: auto"
      >
        <lr-button> ${unbroken}<span slot="end">${adornment}</span> </lr-button>
      </div>
    `);
    const el = wrapper.querySelector("lr-button") as LyraButton;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(
      wrapper.scrollWidth,
      `${direction} wrapper scroll width`
    ).to.be.at.most(wrapper.clientWidth);
    expect(
      el.getBoundingClientRect().width,
      `${direction} host width`
    ).to.be.at.most(wrapper.getBoundingClientRect().width);
    expect(base.scrollWidth, `${direction} base scroll width`).to.be.at.most(
      base.clientWidth
    );
  }
});

it("treats missing light-DOM collections as empty during nested SSR state seeding", () => {
  const el = document.createElement("lr-button") as LyraButton;
  Object.defineProperty(el, "children", {
    configurable: true,
    value: undefined,
  });
  Object.defineProperty(el, "childNodes", {
    configurable: true,
    value: undefined,
  });
  const internals = el as unknown as {
    willUpdate(changed: Map<PropertyKey, unknown>): void;
    startAdornment?: 'graphic' | 'content';
    endAdornment?: 'graphic' | 'content';
    isIconButton: boolean;
  };
  internals.startAdornment = 'graphic';
  internals.endAdornment = 'content';
  internals.isIconButton = true;

  expect(() => internals.willUpdate(new Map())).to.not.throw();
  expect(internals.startAdornment).to.equal(undefined);
  expect(internals.endAdornment).to.equal(undefined);
  expect(internals.isIconButton).to.be.false;
});

it("keeps [part~='base'] border-box -- and sized to a fixed host width -- even when a light-DOM reset gives the host content-box (bug)", async () => {
  // A common global reset ("* { box-sizing: content-box }" or similar) targets the host element
  // directly -- lr-button is a normal light-DOM node, so such a selector does reach :host's own
  // computed box-sizing. [part~='base'] lives in a separate shadow root and declares a literal
  // "box-sizing: border-box" (not "inherit"), so it stays immune regardless: box-sizing is not an
  // inherited CSS property, and a shadow tree only inherits genuinely-inherited properties from
  // :host's computed values in the first place. An explicit host width makes the distinction
  // observable: under content-box a border/padding-bearing host would render wider than its
  // declared width, so this only proves the fix if [part~='base'] (100% of that width) still
  // fits the host's actual rendered box rather than the declared number alone.
  const styleOverride = document.createElement("style");
  styleOverride.textContent =
    "lr-button.content-box-host { box-sizing: content-box; inline-size: 150px; border: 3px solid; padding: 10px; }";
  document.head.append(styleOverride);
  try {
    const el = (await fixture(
      html`<lr-button class="content-box-host">Click</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(el).boxSizing, "host box-sizing").to.equal(
      "content-box"
    );
    expect(getComputedStyle(base).boxSizing, "base box-sizing").to.equal(
      "border-box"
    );
    const hostRect = el.getBoundingClientRect();
    const baseRect = base.getBoundingClientRect();
    expect(hostRect.width, "content-box host renders wider than its declared 150px").to.be.greaterThan(
      150
    );
    expect(baseRect.width, "base must not exceed the host's own rendered box").to.be.at.most(
      hostRect.width + 0.5
    );
    expect(baseRect.height, "base must not exceed the host's own rendered box").to.be.at.most(
      hostRect.height + 0.5
    );
  } finally {
    styleOverride.remove();
  }
});

it('drops the internal aria-controls relationship once the host idref stops resolving', async function () {
  const control = (await fixture(html`
    <div>
      <lr-button aria-controls="panel-one">Toggle</lr-button>
      <div id="panel-one"></div>
    </div>
  `)) as HTMLDivElement;
  const el = control.querySelector('lr-button') as LyraButton;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement & {
    ariaControlsElements?: Element[] | null;
  };
  if (!('ariaControlsElements' in base)) this.skip();

  expect((base.ariaControlsElements ?? []).map((element) => element.id)).to.deep.equal([
    'panel-one',
  ]);

  // The host attribute now names an id that resolves to nothing (renamed away here) -- the
  // internal control must not keep pointing at the previous panel.
  el.setAttribute('aria-controls', 'panel-missing');
  await el.updateComplete;

  expect((base.ariaControlsElements ?? []).length).to.equal(0);
});

it('forwards host aria-keyshortcuts through button/link changes and removal', async () => {
  const el = await fixture<LyraButton>(html`<lr-button aria-keyshortcuts="Control+B">Toggle</lr-button>`);
  const control = () => el.shadowRoot!.querySelector('button, a')!;
  expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = '/settings'; await el.updateComplete;
  expect(control().localName).to.equal('a'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = ''; await el.updateComplete;
  expect(control().localName).to.equal('button'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.removeAttribute('aria-keyshortcuts'); await el.updateComplete;
  expect(control().hasAttribute('aria-keyshortcuts')).to.equal(false);
});

it('supports an inherited font weight override on native button and link surfaces', async () => {
  const group = await fixture<HTMLDivElement>(html`
    <div>
      <lr-button appearance="plain">Save</lr-button>
      <lr-button appearance="plain" href="/settings">Settings</lr-button>
    </div>
  `);
  const buttons = Array.from(group.querySelectorAll<LyraButton>('lr-button'));
  const bases = buttons.map((button) => button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!);
  for (const base of bases) expect(getComputedStyle(base).fontWeight).to.equal('600');
  group.style.setProperty('--lr-button-font-weight', '400');
  for (const base of bases) expect(getComputedStyle(base).fontWeight).to.equal('400');
});

it('lets an explicit --lr-button-width stretch appearance="link", which stays text-wide by default', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 300px">
      <lr-button appearance="link" style="inline-size: 100%">Plain link</lr-button>
      <lr-button appearance="link" style="inline-size: 100%; --lr-button-width: 100%">Full link</lr-button>
    </div>
  `);
  const [plain, full] = [...wrapper.querySelectorAll('lr-button')] as LyraButton[];
  await Promise.all([plain!.updateComplete, full!.updateComplete]);
  const width = (el: LyraButton) => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.getBoundingClientRect().width;
  expect(width(full!)).to.equal(300);
  expect(width(plain!)).to.be.below(150);
});
