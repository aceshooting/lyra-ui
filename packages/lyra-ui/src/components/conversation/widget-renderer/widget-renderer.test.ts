import { fixture, expect, html, oneEvent } from "@open-wc/testing";
import { ReactiveElement } from 'lit';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import "../../lr-input.js";
import "../../lr-widget-renderer.js";
import { createWidgetDocument, type LyraWidgetNode } from "./resolve.js";
import { createWidgetTypeRegistry } from "./registry.js";
import { DEFAULT_WIDGET_TYPE_REGISTRY } from "./default-registry.js";
import type { LyraWidgetRenderer } from "../../lr-widget-renderer.js";

async function captureWarnings(work: () => Promise<void>): Promise<string[]> {
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) =>
    warnings.push(args.map(String).join(" "));
  try {
    await work();
  } finally {
    console.warn = originalWarn;
  }
  return warnings;
}

function documentFor(root: LyraWidgetNode) {
  return createWidgetDocument(root);
}

describe("lr-widget-renderer", () => {
  it("defaults to an empty version-two document surface", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    expect(el.document).to.be.null;
    expect(el.bindingState).to.be.undefined;
    expect(el.registry).to.equal(DEFAULT_WIDGET_TYPE_REGISTRY);
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.children
    ).to.have.lengthOf(0);
  });

  it("renders built-in layout and default mapped widgets from a version-two document", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    el.document = documentFor({
      type: "row",
      props: { gap: "m", align: "stretch", justify: "between" },
      children: [
        { type: "stat", props: { label: "Users", value: "1,204" } },
        { type: "stat", props: { label: "Errors", value: "3" } },
      ],
    });
    await el.updateComplete;

    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    const stats = row.querySelectorAll("lr-stat");
    expect(stats).to.have.lengthOf(2);
    expect((stats[0] as HTMLElement & { label: string }).label).to.equal(
      "Users"
    );
    expect(getComputedStyle(row).alignItems).to.equal("stretch");
    expect(getComputedStyle(row).justifyContent).to.equal("space-between");
  });

  it("renders mapped tags declaratively with stable hydration identity markers", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .document=${documentFor({
          type: "stat",
          id: "summary",
          props: { label: "Summary", value: "42" },
        })}
      ></lr-widget-renderer>`
    );
    const stat = el.shadowRoot!.querySelector("lr-stat")!;
    expect(stat.getAttribute("data-widget-node-key")).to.equal("id:summary");
    expect(stat.getAttribute("data-widget-node-path")).to.equal("0");
  });

  it("skips unknown types and disallowed props", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    const warnings = await captureWarnings(async () => {
      el.document = documentFor({
        type: "row",
        children: [
          { type: "evil-widget", props: { onclick: "alert(1)" } },
          {
            type: "card",
            props: { appearance: "outlined", href: "https://evil.example/" },
          },
        ],
      });
      await el.updateComplete;
    });
    expect(warnings.join("\n")).to.include("evil-widget");
    expect(warnings.join("\n")).to.include("href");
    expect(el.shadowRoot!.innerHTML).to.not.include("evil-widget");
    const card = el.shadowRoot!.querySelector("lr-card") as HTMLElement & {
      appearance: string;
      href?: string;
    };
    expect(card.appearance).to.equal("outlined");
    expect(card.href).to.be.undefined;
  });

  it("emits correlated widget actions only after the registered action event", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .document=${documentFor({
          type: "button",
          id: "refresh-control",
          actionId: "refresh",
          payload: { panel: "summary" },
          children: ["Refresh"],
        })}
      ></lr-widget-renderer>`
    );
    const button = el.shadowRoot!.querySelector("lr-button")!;
    const listener = oneEvent(el, "lr-widget-action");
    button.dispatchEvent(new Event("click", { bubbles: true, composed: true }));
    const event = (await listener) as CustomEvent<{
      actionId: string;
      payload: unknown;
      nodeId: string;
      nodeKey: string;
      nodePath: string;
    }>;
    expect(event.detail).to.deep.equal({
      actionId: "refresh",
      payload: { panel: "summary" },
      nodeId: "refresh-control",
      nodeKey: "id:refresh-control",
      nodePath: "0",
    });
  });

  it("reuses a declaratively keyed mapped element and refreshes its action closure", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    el.document = documentFor({
      type: "button",
      id: "stable-button",
      actionId: "first",
      payload: 1,
    });
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector("lr-button")!;

    el.document = documentFor({
      type: "button",
      id: "stable-button",
      actionId: "second",
      payload: 2,
    });
    await el.updateComplete;
    const second = el.shadowRoot!.querySelector("lr-button")!;
    expect(second === first).to.equal(true);

    const listener = oneEvent(el, "lr-widget-action");
    second.dispatchEvent(new Event("click", { bubbles: true, composed: true }));
    const event = (await listener) as CustomEvent<{ actionId: string }>;
    expect(event.detail.actionId).to.equal("second");
  });

  it('retires a mapped action immediately when capture replaces its document', async () => {
    const action = (actionId: string, payload: number) =>
      documentFor({ type: 'button', id: 'stable', actionId, payload });
    const el = await fixture<LyraWidgetRenderer>(html`
      <lr-widget-renderer .document=${action('first', 1)}></lr-widget-renderer>
    `);
    const button = el.shadowRoot!.querySelector('lr-button')!;
    const actions: unknown[] = [];
    el.addEventListener('lr-widget-action', event => actions.push(event.detail));
    button.addEventListener('click', () => { el.document = action('second', 2); }, { capture: true, once: true });
    button.click();
    expect(actions).to.deep.equal([]);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-button') === button).to.equal(true);
    button.click();
    expect(actions).to.deep.equal([{ actionId: 'second', payload: 2, nodeId: 'stable', nodeKey: 'id:stable', nodePath: '0' }]);
  });

  it('does not reassign props or churn listeners when the resolved mapped node is unchanged', async () => {
    const el = await fixture<LyraWidgetRenderer>(html`
      <lr-widget-renderer
        .document=${documentFor({
          type: 'button',
          id: 'stable-button',
          props: { variant: 'brand' },
          actionId: 'refresh',
        })}
      ></lr-widget-renderer>
    `);
    const button = el.shadowRoot!.querySelector('lr-button') as HTMLElement & {
      variant: string;
    };
    let variant = button.variant;
    let propertyAssignments = 0;
    let listenerAdds = 0;
    let listenerRemovals = 0;
    Object.defineProperty(button, 'variant', {
      configurable: true,
      get: () => variant,
      set: (value: string) => {
        propertyAssignments++;
        variant = value;
      },
    });
    const originalAdd = button.addEventListener.bind(button);
    const originalRemove = button.removeEventListener.bind(button);
    button.addEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ): void => {
      if (type === 'click') listenerAdds++;
      originalAdd(type, listener, options);
    }) as typeof button.addEventListener;
    button.removeEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | EventListenerOptions,
    ): void => {
      if (type === 'click') listenerRemovals++;
      originalRemove(type, listener, options);
    }) as typeof button.removeEventListener;

    el.requestUpdate();
    await el.updateComplete;

    expect(propertyAssignments).to.equal(0);
    expect(listenerAdds).to.equal(0);
    expect(listenerRemovals).to.equal(0);
    expect(button.variant).to.equal('brand');
  });

  it("restores a retained element's original property when a document removes that prop", async () => {
    const registry = createWidgetTypeRegistry([
      [
        "field",
        {
          tag: "lr-input",
          interaction: "none",
          props: { value: "string" },
        },
      ],
    ]);
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer .registry=${registry}></lr-widget-renderer>`
    );
    el.document = documentFor({
      type: "field",
      id: "stable-field",
      props: { value: "Ada" },
    });
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector("lr-input") as HTMLElement & {
      value: string;
    };
    expect(input.value).to.equal("Ada");

    el.document = documentFor({ type: "field", id: "stable-field" });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("lr-input") === input).to.equal(true);
    expect(input.value).to.equal("");
  });

  it("fails closed once and clears stale UI for malformed nested input", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .document=${documentFor({
          type: "stat",
          props: { label: "Previous", value: "1" },
        })}
      ></lr-widget-renderer>`
    );
    expect(el.shadowRoot!.querySelector("lr-stat")).to.exist;
    const events: CustomEvent<{ error: Error }>[] = [];
    el.addEventListener("lr-render-error", (event) => events.push(event));

    el.document = {
      version: "2",
      root: { type: "row", children: [null] } as unknown as LyraWidgetNode,
    };
    await el.updateComplete;
    expect(events).to.have.lengthOf(1);
    expect(events[0]!.detail.error).to.be.instanceOf(Error);
    expect(el.shadowRoot!.querySelector("lr-stat") === null).to.be.true;
  });

  it("puts version and root access inside the same normalized fail-closed path", async () => {
    for (const hostile of [
      {
        get version(): never {
          throw "version accessor failed";
        },
        root: { type: "row" },
      },
      {
        version: "2",
        get root(): never {
          throw "root accessor failed";
        },
      },
    ]) {
      const el = await fixture<LyraWidgetRenderer>(
        html`<lr-widget-renderer
          .document=${documentFor({
            type: "stat",
            props: { label: "Previous", value: "1" },
          })}
        ></lr-widget-renderer>`
      );
      const renderedError = oneEvent(el, "lr-render-error");
      el.document = hostile as never;
      await el.updateComplete;
      const event = (await renderedError) as CustomEvent<{ error: Error }>;
      expect(event.detail.error).to.be.instanceOf(Error);
      expect((event.detail.error as Error).message).to.equal(
        "lr-widget-renderer: document resolution failed"
      );
      expect(el.shadowRoot!.querySelector("lr-stat") === null).to.be.true;
    }
  });

  it('normalizes a non-Error registry failure at the renderer boundary', async () => {
    const baseRegistry = createWidgetTypeRegistry();
    const hostileRegistry = new Proxy(baseRegistry, {
      get(target, key, receiver) {
        if (key === 'get') {
          return () => {
            throw 'registry lookup failed';
          };
        }
        return Reflect.get(target, key, receiver);
      },
    });
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer .registry=${hostileRegistry}></lr-widget-renderer>`,
    );
    const renderedError = oneEvent(el, 'lr-render-error');

    el.document = documentFor({ type: 'provider-widget' });
    await el.updateComplete;

    const event = (await renderedError) as CustomEvent<{ error: Error }>;
    expect(event.detail.error.message).to.equal('lr-widget-renderer: document resolution failed');
  });

  it("fails closed for an unsupported document version without using a legacy tree", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    const renderedError = oneEvent(el, "lr-render-error");
    el.document = {
      version: "1",
      root: { type: "stat", props: { label: "Old", value: "1" } },
    } as never;
    await el.updateComplete;
    const event = (await renderedError) as CustomEvent<{ error: Error }>;
    expect((event.detail.error as Error).message).to.include(
      "unsupported document version"
    );
    expect(el.shadowRoot!.querySelector("lr-stat") === null).to.be.true;
  });

  it("treats a null document root as malformed rather than as an empty document", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    const renderedError = oneEvent(el, "lr-render-error");
    el.document = { version: "2", root: null } as never;
    await el.updateComplete;
    const event = (await renderedError) as CustomEvent<{ error: Error }>;
    expect(event.detail.error).to.be.instanceOf(Error);
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.children
    ).to.have.lengthOf(0);
  });

  it("treats explicit bindingState=null as state, not as a fallback sentinel", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    el.bindingState = null;
    el.document = documentFor({
      type: "text",
      id: "status",
      props: { value: { $bind: "", fallback: "not-null" } },
    });
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="text"]')!.textContent?.trim()
    ).to.equal("");
  });

  it("keeps custom registry ownership isolated per renderer", async () => {
    const firstRegistry = createWidgetTypeRegistry([
      [
        "custom",
        {
          tag: "lr-badge",
          interaction: "none",
          props: { variant: "string" },
        },
      ],
    ]);
    const secondRegistry = createWidgetTypeRegistry([
      [
        "custom",
        {
          tag: "lr-card",
          interaction: "none",
          props: { appearance: "string" },
        },
      ],
    ]);
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-widget-renderer
        .registry=${firstRegistry}
        .document=${documentFor({
          type: "custom",
          props: { variant: "success" },
        })}
      ></lr-widget-renderer>
      <lr-widget-renderer
        .registry=${secondRegistry}
        .document=${documentFor({
          type: "custom",
          props: { appearance: "outlined" },
        })}
      ></lr-widget-renderer>
    </div>`);
    const renderers = wrapper.querySelectorAll("lr-widget-renderer");
    expect(renderers[0]!.shadowRoot!.querySelector("lr-badge")).to.exist;
    expect(renderers[0]!.shadowRoot!.querySelector("lr-card") === null).to.be
      .true;
    expect(renderers[1]!.shadowRoot!.querySelector("lr-card")).to.exist;
    expect(renderers[1]!.shadowRoot!.querySelector("lr-badge") === null).to.be
      .true;
  });

  it("emits controlled state changes with stable node identity and preserves null detail", async () => {
    const registry = createWidgetTypeRegistry([
      [
        "field",
        {
          tag: "lr-input",
          props: { value: "string" },
          interaction: "control",
          bindings: { value: { event: "lr-input" } },
        },
      ],
    ]);
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .registry=${registry}
        .bindingState=${{ name: "Ada" }}
        .document=${documentFor({
          id: "name-field",
          type: "field",
          props: { value: { $bind: "/name" } },
        })}
      ></lr-widget-renderer>`
    );
    const input = el.shadowRoot!.querySelector("lr-input") as HTMLElement & {
      value: string;
    };
    expect(input.value).to.equal("Ada");
    input.value = "property fallback";
    const changed = oneEvent(el, "lr-widget-state-change");
    input.dispatchEvent(
      new CustomEvent("lr-input", {
        bubbles: true,
        composed: true,
        detail: { value: null },
      })
    );
    const event = (await changed) as CustomEvent<{
      path: string;
      value: unknown;
      nodeId: string;
      nodeKey: string;
      nodePath: string;
      prop: string;
    }>;
    expect(event.detail).to.deep.equal({
      path: "/name",
      value: null,
      nodeId: "name-field",
      nodeKey: "id:name-field",
      nodePath: "0",
      prop: "value",
    });
  });

  it('falls back to the mapped property when a binding event has no detail value', async () => {
    const registry = createWidgetTypeRegistry([
      [
        'field',
        {
          tag: 'lr-input',
          props: { value: 'string' },
          interaction: 'control',
          bindings: { value: { event: 'lr-input' } },
        },
      ],
    ]);
    const el = await fixture<LyraWidgetRenderer>(html`
      <lr-widget-renderer
        .registry=${registry}
        .bindingState=${{ name: 'Ada' }}
        .document=${documentFor({
          id: 'name-field',
          type: 'field',
          props: { value: { $bind: '/name' } },
        })}
      ></lr-widget-renderer>
    `);
    const input = el.shadowRoot!.querySelector('lr-input') as HTMLElement & { value: string };
    input.value = 'Grace';
    const changed = oneEvent(el, 'lr-widget-state-change');

    input.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));

    expect((await changed).detail.value).to.equal('Grace');
  });

  it("renders a bound value for a control that registers no change event and never requests a state change from it", async () => {
    const registry = createWidgetTypeRegistry([
      [
        "field",
        {
          tag: "lr-input",
          props: { value: "string" },
          interaction: "control",
        },
      ],
    ]);
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .registry=${registry}
        .bindingState=${{ name: "Ada" }}
        .document=${documentFor({
          id: "readonly-field",
          type: "field",
          props: { value: { $bind: "/name" } },
        })}
      ></lr-widget-renderer>`
    );
    const input = el.shadowRoot!.querySelector("lr-input") as HTMLElement & {
      value: string;
    };
    expect(input.value).to.equal("Ada");
    let requests = 0;
    el.addEventListener("lr-widget-state-change", () => requests++);

    input.dispatchEvent(new CustomEvent("lr-input", { bubbles: true, composed: true, detail: { value: "Grace" } }));

    expect(requests).to.equal(0);
    el.bindingState = { name: "Grace" };
    await el.updateComplete;
    expect(input.value).to.equal("Grace");
  });

  it("detaches obsolete binding/action callbacks when nodes disappear", async () => {
    const registry = createWidgetTypeRegistry([
      [
        "field",
        {
          tag: "lr-input",
          props: { value: "string" },
          interaction: "control",
          bindings: { value: { event: "lr-input" } },
        },
      ],
      [
        "action",
        {
          tag: "lr-button",
          interaction: "control",
          action: { event: "click" },
        },
      ],
    ]);
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer .registry=${registry}></lr-widget-renderer>`
    );
    el.bindingState = { removed: "Ada" };
    el.document = documentFor({
      type: "row",
      children: [
        {
          id: "removed-field",
          type: "field",
          props: { value: { $bind: "/removed" } },
        },
        { id: "removed-action", type: "action", actionId: "remove" },
      ],
    });
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector("lr-input")!;
    const button = el.shadowRoot!.querySelector("lr-button")!;
    let stateChanges = 0;
    let actions = 0;
    el.addEventListener("lr-widget-state-change", () => stateChanges++);
    el.addEventListener("lr-widget-action", () => actions++);

    el.document = documentFor({ type: "row" });
    input.dispatchEvent(new Event('lr-input', { bubbles: true, composed: true }));
    expect(stateChanges).to.equal(0);
    await el.updateComplete;
    input.dispatchEvent(
      new Event("lr-input", { bubbles: true, composed: true })
    );
    button.dispatchEvent(new Event("click", { bubbles: true, composed: true }));
    expect(stateChanges).to.equal(0);
    expect(actions).to.equal(0);
  });

  it("rejects a bound native-control descendant beneath an actionable mapped control", async () => {
    const registry = createWidgetTypeRegistry([
      [
        "outer",
        {
          tag: "lr-button",
          interaction: "control",
          action: { event: "click" },
        },
      ],
      [
        "bound-input",
        {
          tag: "lr-input",
          props: { value: "string" },
          interaction: "control",
          bindings: { value: { event: "lr-input" } },
        },
      ],
    ]);
    let el!: LyraWidgetRenderer;
    const warnings = await captureWarnings(async () => {
      el = await fixture<LyraWidgetRenderer>(
        html`<lr-widget-renderer
          .registry=${registry}
          .bindingState=${{ name: "Ada" }}
          .document=${documentFor({
            type: "outer",
            id: "outer",
            actionId: "save",
            children: [
              "Save",
              {
                type: "bound-input",
                id: "nested-name",
                props: { value: { $bind: "/name" } },
              },
            ],
          })}
        ></lr-widget-renderer>`
      );
    });
    expect(warnings).to.deep.equal([
      '[lr-widget-renderer] skipped a control descendant inside control type "outer"',
    ]);
    expect(el.shadowRoot!.querySelector("lr-button")).to.exist;
    expect(el.shadowRoot!.querySelector("lr-input") === null).to.be.true;
    await expect(el).to.be.accessible();
  });

  it("clears a duplicate-id document rather than reconciling ambiguous occurrences", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer></lr-widget-renderer>`
    );
    const error = oneEvent(el, "lr-render-error");
    // Exercise the renderer's untyped property boundary directly; the public factory rejects this
    // malformed identity graph before it can become a document.
    const warnings = await captureWarnings(async () => {
      el.document = {
        version: "2",
        root: {
          type: "row",
          children: [
            { type: "stat", id: "duplicate", props: { label: "One", value: "1" } },
            { type: "stat", id: "duplicate", props: { label: "Two", value: "2" } },
          ],
        },
      };
      await el.updateComplete;
      await error;
    });
    expect(warnings).to.deep.equal([
      '[lr-widget-renderer] rejected duplicate widget id "duplicate"',
    ]);
    expect(el.shadowRoot!.querySelectorAll("lr-stat")).to.have.lengthOf(0);
  });

  it("wraps long content in a 320px RTL allocation", async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size:320px">
        <lr-widget-renderer
          style="display:block;inline-size:100%"
        ></lr-widget-renderer>
      </div>
    `);
    const el = container.querySelector(
      "lr-widget-renderer"
    ) as LyraWidgetRenderer;
    const long = "WidgetPayloadWithoutNaturalBreaks".repeat(16);
    el.document = documentFor({
      type: "row",
      props: { gap: "m" },
      children: [long, { type: "stat", props: { label: long, value: long } }],
    });
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    expect(Math.round(container.getBoundingClientRect().width)).to.equal(320);
    expect(container.scrollWidth).to.be.at.most(container.clientWidth + 1);
    expect(row.scrollWidth).to.be.at.most(row.clientWidth + 1);
  });

  it("renders a mixed document accessibly", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .document=${documentFor({
          type: "row",
          children: [
            { type: "stat", props: { label: "Users", value: "1,204" } },
            {
              type: "button",
              id: "go-button",
              actionId: "go",
              children: ["Go"],
            },
          ],
        })}
      ></lr-widget-renderer>`
    );
    await expect(el).to.be.accessible();
  });
  it("replaces a stale action handler on a reused element so one click emits only the current action", async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .document=${documentFor({
          type: "button",
          id: "ctl",
          actionId: "first",
          children: ["Go"],
        })}
      ></lr-widget-renderer>`
    );
    const button = el.shadowRoot!.querySelector("lr-button")!;
    el.document = documentFor({
      type: "button",
      id: "ctl",
      actionId: "second",
      children: ["Go"],
    });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("lr-button") === button).to.be.true;
    const ids: string[] = [];
    el.addEventListener("lr-widget-action", (e) =>
      ids.push((e as CustomEvent<{ actionId: string }>).detail.actionId)
    );
    button.dispatchEvent(new Event("click", { bubbles: true, composed: true }));
    expect(ids).to.deep.equal(["second"]);
  });
});

it('reports each invalid document after clearing the previous tree', async () => {
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer></lr-widget-renderer>`);
  el.document = documentFor({ type: 'text', props: { text: 'Previous' } });
  await el.updateComplete;
  const root = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(root.childElementCount).to.be.greaterThan(0);
  const counts: number[] = [];
  el.addEventListener('lr-render-error', () => counts.push(root.childElementCount));
  el.document = { version: 'invalid' } as unknown as NonNullable<typeof el.document>;
  await el.updateComplete;
  await Promise.resolve();
  el.bindingState = {};
  await el.updateComplete;
  await Promise.resolve();
  expect(counts).to.deep.equal([0]);
});

it('wraps built-in text in a narrow nested row', async () => {
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer style="inline-size:160px"
    .document=${documentFor({ type: 'row', children: [{ type: 'text', props: { value: 'abcdefgh'.repeat(40) } }] })}
  ></lr-widget-renderer>`);
  const text = el.shadowRoot!.querySelector<HTMLElement>('[part="text"]')!;
  expect(text.textContent?.trim()).to.equal('abcdefgh'.repeat(40));
  expect(text.scrollWidth).to.be.at.most(el.clientWidth + 1);
  expect(text.clientHeight).to.be.greaterThan(32);
});

it('lets consumer ::part rules override the layout of row, col and text nodes', async () => {
  const sheet = document.createElement('style');
  sheet.textContent = 'lr-widget-renderer.override::part(row){flex-wrap:nowrap}'
    + 'lr-widget-renderer.override::part(text){display:grid}';
  document.head.append(sheet);
  try {
    const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer class="override" .document=${documentFor({
      type: 'row', props: { gap: 'm' }, children: [{ type: 'text', props: { value: 'x' } }] })}></lr-widget-renderer>`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
    const text = el.shadowRoot!.querySelector<HTMLElement>('[part="text"]')!;
    expect(getComputedStyle(row).flexWrap).to.equal('nowrap');
    expect(getComputedStyle(row).columnGap).to.not.equal('normal');
    expect(getComputedStyle(text).display).to.equal('grid');
  } finally {
    sheet.remove();
  }
});

it('keeps unchanged field properties and listeners when a sibling binding changes', async () => {
  const registry = createWidgetTypeRegistry([['field', { tag: 'lr-input', props: { value: 'string' },
    interaction: 'control', bindings: { value: { event: 'lr-input' } } }]]);
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry}
    .bindingState=${{ left: 'A', right: 'B' }} .document=${documentFor({ type: 'row',
      children: ['left', 'right'].map(id => ({ id, type: 'field', props: { value: { $bind: '/' + id } } })) })}
  ></lr-widget-renderer>`);
  const [left, right] = el.shadowRoot!.querySelectorAll('lr-input');
  let writes = 0;
  let removals = 0;
  Object.defineProperty(left!, 'value', { configurable: true, get: () => 'A', set: () => { writes++; } });
  const target: EventTarget = left!;
  const remove = target.removeEventListener.bind(target);
  target.removeEventListener = (type, handler, options) => {
    if (type === 'lr-input') removals++;
    remove(type, handler, options);
  };
  el.bindingState = { left: 'A', right: 'C' };
  await el.updateComplete;
  expect(right!.value).to.equal('C');
  expect([writes, removals]).to.deep.equal([0, 0]);
  const event = oneEvent(el, 'lr-widget-state-change');
  left!.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'D' } }));
  expect((await event).detail.path).to.equal('/left');
});

it('restores keyed field subscriptions across a detach and retires removed bindings', async () => {
  const registry = createWidgetTypeRegistry([['field', { tag: 'lr-input', props: { value: 'string' },
    interaction: 'control', bindings: { value: { event: 'lr-input' } } }]]);
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry}
    .bindingState=${{ name: 'First' }} .document=${documentFor({ id: 'field', type: 'field', props: { value: { $bind: '/name' } } })}>
  </lr-widget-renderer>`);
  const field = el.shadowRoot!.querySelector('lr-input')!;
  const parent = el.parentNode!;
  let changes = 0;
  el.addEventListener('lr-widget-state-change', () => changes++);
  el.remove();
  el.bindingState = { name: 'Second' };
  await el.updateComplete;
  field.dispatchEvent(new Event('lr-input'));
  expect(changes).to.equal(0);
  parent.appendChild(el);
  expect(field.value).to.equal('Second');
  field.dispatchEvent(new Event('lr-input'));
  expect(changes).to.equal(1);
  el.document = documentFor({ id: 'field', type: 'field' });
  await el.updateComplete;
  expect(field.value).to.equal('');
  field.dispatchEvent(new Event('lr-input'));
  expect(changes).to.equal(1);
});

it('stops obsolete binding events after a synchronous document or state replacement', async () => {
  const registry = createWidgetTypeRegistry([['field', { tag: 'lr-input', props: { value: 'string' },
    interaction: 'control', action: { event: 'lr-input' }, bindings: { value: { event: 'lr-input' } } }]]);
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry}
    .bindingState=${{ name: 'A' }} .document=${documentFor({ id: 'field', type: 'field', actionId: 'edit',
      props: { value: { $bind: '/name' } } })}></lr-widget-renderer>`);
  const field = el.shadowRoot!.querySelector('lr-input')!;
  let changes = 0;
  el.addEventListener('lr-widget-state-change', () => changes++);
  el.addEventListener('lr-widget-action', () => { el.bindingState = { name: 'B' }; }, { once: true });
  field.dispatchEvent(new Event('lr-input'));
  expect(changes).to.equal(0);
  await el.updateComplete;
  field.dispatchEvent(new CustomEvent('lr-input', { detail: {
    get value() { el.document = null; return 'obsolete'; }
  } }));
  expect(changes).to.equal(0);
});

it('fails closed for a bound mapped control without a stable id even when bound state is absent or null', async () => {
  const registry = createWidgetTypeRegistry([
    [
      'field',
      {
        tag: 'lr-input',
        props: { value: 'string' },
        interaction: 'control',
        bindings: { value: { event: 'lr-input' } },
      },
    ],
  ]);
  for (const bindingState of [{}, { name: null }]) {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer .registry=${registry} .bindingState=${bindingState}></lr-widget-renderer>`,
    );
    const errorEvent = oneEvent(el, 'lr-render-error');
    const warnings = await captureWarnings(async () => {
      el.document = documentFor({
        type: 'field',
        props: { value: { $bind: '/name' } },
      });
      await el.updateComplete;
      const event = (await errorEvent) as CustomEvent<{ error: Error }>;
      expect(event.detail.error).to.be.instanceOf(TypeError);
    });
    expect(warnings).to.deep.equal([
      '[lr-widget-renderer] rejected stateful or actionable type "field" without a stable id',
    ]);
    expect(el.shadowRoot!.querySelector('lr-input') === null).to.equal(true);
  }
});

it('keeps bound mapped controls quiet and interactive when bound state is absent or null', async () => {
  const registry = createWidgetTypeRegistry([
    [
      'field',
      {
        tag: 'lr-input',
        props: { value: 'string' },
        interaction: 'control',
        bindings: { value: { event: 'lr-input' } },
      },
    ],
  ]);
  for (const bindingState of [{}, { name: null }]) {
    let el!: LyraWidgetRenderer;
    const warnings = await captureWarnings(async () => {
      el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer
        .registry=${registry}
        .bindingState=${bindingState}
        .document=${documentFor({
          id: 'name-field',
          type: 'field',
          props: { value: { $bind: '/name' } },
        })}
      ></lr-widget-renderer>`);
    });
    expect(warnings).to.deep.equal([]);
    const input = el.shadowRoot!.querySelector('lr-input') as HTMLElement & { value: string };
    expect(input.value).to.equal('');
    const changed = oneEvent(el, 'lr-widget-state-change');
    input.dispatchEvent(
      new CustomEvent('lr-input', {
        bubbles: true,
        composed: true,
        detail: { value: 'Grace' },
      }),
    );
    expect((await changed).detail).to.deep.equal({
      path: '/name',
      value: 'Grace',
      nodeId: 'name-field',
      nodeKey: 'id:name-field',
      nodePath: '0',
      prop: 'value',
    });
  }
});

it('restores upgraded defaults without cross-document poisoning after adopting a lazily upgraded widget', async () => {
  const tag = 'widget-adopted-late-probe';
  const registry = createWidgetTypeRegistry([
    ['late', { tag, interaction: 'none', props: { label: 'string' } }],
  ]);
  const adoptedEl = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer
    .registry=${registry}
    .document=${documentFor({ type: 'late', props: { label: 'AdoptedAssigned' } })}
  ></lr-widget-renderer>`);
  const mainEl = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer
    .registry=${registry}
    .document=${documentFor({ type: 'late', props: { label: 'MainAssigned' } })}
  ></lr-widget-renderer>`);

  class AdoptedLateProbe extends ReactiveElement {
    static override properties = { label: {} };
    declare label: string;
    constructor() {
      super();
      this.label = 'Default';
    }
  }
  customElements.define(tag, AdoptedLateProbe);
  const adoptedProbe = adoptedEl.shadowRoot!.querySelector(tag) as AdoptedLateProbe;
  const mainProbe = mainEl.shadowRoot!.querySelector(tag) as AdoptedLateProbe;
  await adoptedProbe.updateComplete;
  await mainProbe.updateComplete;
  expect(adoptedProbe.label).to.equal('AdoptedAssigned');
  expect(mainProbe.label).to.equal('MainAssigned');

  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDoc = iframe.contentDocument!;
  try {
    expect(iframe.contentWindow!.customElements.get(tag)).to.equal(undefined);
    frameDoc.adoptNode(adoptedEl);
    frameDoc.body.append(adoptedEl);
    await adoptedEl.updateComplete;

    adoptedEl.document = documentFor({ type: 'late' });
    await adoptedEl.updateComplete;
    expect(adoptedEl.shadowRoot!.querySelector(tag) === adoptedProbe).to.equal(true);
    expect(adoptedProbe.label).to.equal('Default');

    mainEl.document = documentFor({ type: 'late' });
    await mainEl.updateComplete;
    expect(mainEl.shadowRoot!.querySelector(tag) === mainProbe).to.equal(true);
    expect(mainProbe.label).to.equal('Default');
  } finally {
    adoptedEl.remove();
    iframe.remove();
  }
});

it('renders no template whitespace under white-space: pre-wrap', async () => {
  const container = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-widget-renderer
    .document=${documentFor({
      type: 'col',
      props: { gap: 's' },
      children: [
        {
          type: 'row',
          props: { gap: 's' },
          children: [
            { type: 'text', props: { value: 'Heading' }, children: ['Subtitle'] },
            'Plain text child',
          ],
        },
      ],
    })}
  ></lr-widget-renderer></div>`);
  const renderer = container.querySelector<LyraWidgetRenderer>('lr-widget-renderer')!;
  await renderer.updateComplete;
  expect(renderedTemplateWhitespace(container)).to.deep.equal([]);
});

it('reverts a mapped bound control draft when the host rejects or clamps lr-widget-state-change', async () => {
  const registry = createWidgetTypeRegistry([
    [
      'field',
      {
        tag: 'lr-input',
        props: { value: 'string' },
        interaction: 'control',
        bindings: { value: { event: 'lr-input' } },
      },
    ],
  ]);
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer
    .registry=${registry}
    .bindingState=${{ name: 'Ada' }}
    .document=${documentFor({
      id: 'f1',
      type: 'field',
      props: { value: { $bind: '/name' } },
    })}
  ></lr-widget-renderer>`);
  const input = el.shadowRoot!.querySelector('lr-input') as HTMLElement & { value: string };
  expect(input.value).to.equal('Ada');

  // Host clamps by reassigning a fresh bindingState carrying the previous value.
  el.addEventListener(
    'lr-widget-state-change',
    () => {
      el.bindingState = { name: 'Ada' };
    },
    { once: true },
  );
  input.value = 'Bad';
  input.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'Bad' } }));
  await el.updateComplete;
  expect(input.value).to.equal('Ada');

  // Host rejects without touching bindingState at all.
  input.value = 'Rejected';
  input.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'Rejected' } }));
  await Promise.resolve();
  await el.updateComplete;
  expect(input.value).to.equal('Ada');

  // Absent bindingState also restores the control default after a rejected edit.
  el.bindingState = {};
  await el.updateComplete;
  expect(input.value).to.equal('');
  input.value = 'Ghost';
  input.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'Ghost' } }));
  await Promise.resolve();
  await el.updateComplete;
  expect(input.value).to.equal('');
});

it('forwards .strings overrides to mapped Lyra elements and updates them reactively', async () => {
  const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer
    .strings=${{ markdownTableRegion: 'Tableau' }}
    .document=${documentFor({
      type: 'markdown',
      props: { content: '| A | B |\n| - | - |\n| 1 | 2 |' },
    })}
  ></lr-widget-renderer>`);
  await el.updateComplete;
  const md = el.shadowRoot!.querySelector('lr-markdown') as HTMLElement & {
    strings?: Record<string, string>;
    updateComplete: Promise<unknown>;
  };
  await md.updateComplete;
  expect(md.strings?.['markdownTableRegion']).to.equal('Tableau');

  el.strings = { markdownTableRegion: 'Tabelle' };
  await el.updateComplete;
  await md.updateComplete;
  expect(md.strings?.['markdownTableRegion']).to.equal('Tabelle');
});

it('disables remote markdown images by default in DEFAULT_WIDGET_TYPE_REGISTRY and blocks authored overrides', async () => {
  let el!: LyraWidgetRenderer;
  const warnings = await captureWarnings(async () => {
    el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer
      .document=${documentFor({
        type: 'markdown',
        props: {
          content: '![tracker](https://example.test/pixel.png) Safe text',
          withoutImages: false,
        },
      })}
    ></lr-widget-renderer>`);
    await el.updateComplete;
  });
  expect(warnings.some((warning) => warning.includes('withoutImages'))).to.equal(true);
  const md = el.shadowRoot!.querySelector('lr-markdown') as HTMLElement & {
    withoutImages?: boolean;
    updateComplete: Promise<unknown>;
  };
  await md.updateComplete;
  expect(md.withoutImages).to.equal(true);
  expect(md.shadowRoot!.querySelector('img') === null).to.equal(true);
  expect(md.shadowRoot!.textContent).to.contain('Safe text');
});
