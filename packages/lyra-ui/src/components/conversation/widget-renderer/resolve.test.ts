import { expect } from "@open-wc/testing";
import { captureDevWarnings } from "../../../../test/expected-dev-warnings.js";
import {
  createWidgetDocument,
  resolveTree,
  WIDGET_MAX_STRING_LENGTH,
  type ResolveContext,
  type ResolvedElement,
  type ResolvedNode,
  type LyraWidgetNode,
} from "./resolve.js";
import {
  readWidgetPointer,
  WIDGET_MAX_DEPTH,
  WIDGET_MAX_NODES,
  WIDGET_MAX_PROPS_PER_NODE,
  WIDGET_MAX_WARNINGS,
} from "../../../internal/widget-resolver.js";
import {
  createWidgetTypeRegistry,
  type LyraWidgetTypeRegistry,
} from "./registry.js";

type MutableWidgetNode = {
  -readonly [Key in keyof LyraWidgetNode]: LyraWidgetNode[Key];
};

function resolvedElement(node: ResolvedNode | null): ResolvedElement {
  if (!node || node.kind === 'text') {
    throw new TypeError('Expected a resolved element node.');
  }
  return node;
}

describe("createWidgetDocument", () => {
  it("takes an immediate frozen structural snapshot without cloning opaque leaves", () => {
    const propLeaf = { value: 1 };
    const payload = { request: "open" };
    const child: MutableWidgetNode = {
      type: "button",
      id: "open",
      props: { data: propLeaf },
      actionId: "open-action",
      payload,
    };
    const children: Array<LyraWidgetNode | string> = [child, "before"];
    const root: LyraWidgetNode = { type: "row", children };

    const document = createWidgetDocument(root);
    child.type = "mutated";
    children[1] = "after";
    children.push({ type: "text" });

    expect(document).to.deep.include({ version: "2" });
    expect(document.root.children).to.have.length(2);
    expect(document.root.children?.[0]).to.deep.include({ type: "button" });
    expect(document.root.children?.[1]).to.equal("before");
    expect(Object.isFrozen(document)).to.be.true;
    expect(Object.isFrozen(document.root)).to.be.true;
    expect(Object.isFrozen(document.root.children)).to.be.true;
    const snappedChild = document.root.children?.[0] as LyraWidgetNode;
    expect(Object.isFrozen(snappedChild)).to.be.true;
    expect(Object.isFrozen(snappedChild.props)).to.be.true;
    expect(snappedChild.props?.["data"]).to.equal(propLeaf);
    expect(snappedChild.payload).to.equal(payload);
    expect(Object.isFrozen(propLeaf)).to.be.false;
    expect(Object.isFrozen(payload)).to.be.false;
  });

  it("uses the renderer node budget without reading a sibling outside it", () => {
    const children = Array.from(
      { length: WIDGET_MAX_NODES + 1 },
      () => ({ type: "text" }) as LyraWidgetNode
    );
    Object.defineProperty(children, WIDGET_MAX_NODES - 1, {
      configurable: true,
      get(): never {
        throw new Error("outside the admitted prefix");
      },
    });

    const document = createWidgetDocument({ type: "row", children });
    expect(document.root.children).to.have.length(WIDGET_MAX_NODES - 1);
  });

  it("fails closed for malformed, cyclic, duplicate-id, and hostile structures", () => {
    const cyclic: { type: string; children?: unknown[] } = { type: "row" };
    cyclic.children = [cyclic];
    const hostile = {
      get type(): never {
        throw new Error("hostile type");
      },
    };
    const invalid: unknown[] = [
      null,
      { children: [] },
      { type: "row", props: [] },
      { type: "row", children: [null] },
      { type: "row", children: { type: "text" } },
      { type: "text", id: "" },
      {
        type: "text",
        get id(): never {
          throw new Error("hostile id");
        },
      },
      {
        type: "button",
        actionId: "open",
        get payload(): never {
          throw new Error("hostile payload");
        },
      },
      cyclic,
      hostile,
      {
        type: "row",
        children: [
          { type: "text", id: "same" },
          { type: "text", id: "same" },
        ],
      },
    ];

    for (const root of invalid) {
      expect(() => createWidgetDocument(root as LyraWidgetNode)).to.throw(
        TypeError
      );
    }
  });

  it("rejects an invalid slot or actionId on a document node", () => {
    expect(() =>
      createWidgetDocument({ type: "row", slot: " bad " } as LyraWidgetNode)
    ).to.throw(TypeError);
    expect(() =>
      createWidgetDocument({ type: "row", actionId: "" } as LyraWidgetNode)
    ).to.throw(TypeError);
  });

  it("rejects deceptive child arrays with an invalid length or a sparse admitted entry", () => {
    const invalidLength = new Proxy([], {
      get(target, key, receiver) {
        if (key === "length") return -1;
        return Reflect.get(target, key, receiver);
      },
    });
    const sparse = new Array(1);

    expect(() =>
      createWidgetDocument({ type: "row", children: invalidLength })
    ).to.throw(TypeError);
    expect(() =>
      createWidgetDocument({ type: "row", children: sparse })
    ).to.throw(TypeError);
  });

  it("copies only own enumerable document props", () => {
    const props = Object.assign(Object.create({ inherited: "ignored" }), {
      own: "retained",
    }) as Record<string, unknown>;
    const document = createWidgetDocument({ type: "row", props });

    expect(document.root.props).to.deep.equal({ own: "retained" });
  });

  it("caps admitted document props and fails closed on a throwing prop getter", () => {
    const props: Record<string, unknown> = {};
    for (let index = 0; index < WIDGET_MAX_PROPS_PER_NODE + 5; index++) {
      props[`p${index}`] = index;
    }
    const document = createWidgetDocument({ type: "row", props });
    expect(Object.keys(document.root.props ?? {})).to.have.lengthOf(
      WIDGET_MAX_PROPS_PER_NODE
    );

    const hostileProps: Record<string, unknown> = {};
    Object.defineProperty(hostileProps, "bad", {
      enumerable: true,
      get(): never {
        throw new Error("hostile prop");
      },
    });
    expect(() =>
      createWidgetDocument({ type: "row", props: hostileProps })
    ).to.throw(TypeError);
  });

  it("silently drops document descendants beyond the depth cap rather than throwing", () => {
    let deep: LyraWidgetNode = { type: "row" };
    for (let index = 0; index <= WIDGET_MAX_DEPTH + 2; index++) {
      deep = { type: "row", children: [deep] };
    }
    const document = createWidgetDocument(deep);
    let depth = 0;
    let node: LyraWidgetNode | undefined = document.root;
    while (node?.children && node.children.length > 0) {
      depth += 1;
      node = node.children[0] as LyraWidgetNode;
    }
    expect(depth).to.equal(WIDGET_MAX_DEPTH);
  });
});

function ctx(
  registry: LyraWidgetTypeRegistry = createWidgetTypeRegistry(),
  warnings: string[] = [],
  bindingState: unknown = undefined
): ResolveContext {
  return {
    registry,
    bindingState,
    warned: new Set(),
    warn: (message) => warnings.push(message),
  };
}

describe("resolveTree (bounded allowlist enforcement)", () => {
  it("rejects mutable structural maps at an untyped registry boundary", () => {
    const mutable = new Map([
      ["card", { tag: "lr-card", interaction: "none" }],
    ]);
    expect(() => resolveTree({ type: "card" }, ctx(mutable as never))).to.throw(
      TypeError
    );
  });

  it("skips an unknown type and its subtree with one warning", () => {
    const warnings: string[] = [];
    const resolved = resolveTree(
      { type: "evil-widget", children: [{ type: "row" }] },
      ctx(createWidgetTypeRegistry(), warnings)
    );
    expect(resolved).to.be.null;
    expect(warnings).to.have.lengthOf(1);
    expect(warnings[0]).to.include("evil-widget");
  });

  it("filters mapped props by primitive type and applies forced props last", () => {
    const registry = createWidgetTypeRegistry([
      [
        "card",
        {
          tag: "lr-card",
          interaction: "none",
          props: { appearance: "string", disabled: "boolean" },
          forcedProps: { disabled: true },
        },
      ],
    ]);
    const resolved = resolveTree(
      {
        type: "card",
        props: { appearance: "outlined", disabled: false, href: "bad" },
      },
      ctx(registry)
    );
    expect(resolved?.kind).to.equal("mapped");
    expect(resolvedElement(resolved).props).to.deep.equal({
      appearance: "outlined",
      disabled: true,
    });
  });

  it("drops unallowlisted named slots without dropping their nodes", () => {
    const registry = createWidgetTypeRegistry([
      ["card", { tag: "lr-card", interaction: "none", slots: ["header"] }],
    ]);
    const resolved = resolveTree(
      {
        type: "card",
        children: [
          { type: "text", slot: "header", children: ["ok"] },
          { type: "text", slot: "footer", children: ["default"] },
        ],
      },
      ctx(registry)
    );
    expect(resolvedElement(resolved).children[0]?.slot).to.equal("header");
    expect(resolvedElement(resolved).children[1]?.slot).to.be.undefined;
  });

  it("resolves structural rows, columns, text and raw string children", () => {
    const resolved = resolveTree(
      {
        type: "row",
        props: { gap: "m", align: "center", justify: "between" },
        children: ["hello", { type: "text", props: { value: "world" } }],
      },
      ctx()
    );
    expect(resolved?.kind).to.equal("builtin-row");
    expect(resolvedElement(resolved).props).to.deep.equal({
      gap: "m",
      align: "center",
      justify: "between",
    });
    expect(resolvedElement(resolved).children[0]).to.deep.include({
      nodeKey: "path:0.0",
      nodePath: "0.0",
      kind: "text",
      text: "hello",
    });
    expect(resolvedElement(resolved).children[1]?.kind).to.equal("builtin-text");
  });

  it("fails closed for malformed roots, nested shapes and cycles", () => {
    const cyclic: MutableWidgetNode = { type: "row" };
    cyclic.children = [cyclic];
    const malformed: unknown[] = [
      null,
      "bad",
      { children: [] },
      { type: "row", children: [null] },
      { type: "row", children: { type: "text" } },
      { type: "row", props: [] },
      cyclic,
    ];
    for (const input of malformed) {
      expect(resolveTree(input as LyraWidgetNode, ctx())).to.be.null;
    }
  });

  it("rejects malformed slot and action identifiers during resolution", () => {
    for (const input of [
      { type: "row", slot: " bad " },
      { type: "row", actionId: "" },
    ]) {
      expect(resolveTree(input as LyraWidgetNode, ctx())).to.be.null;
    }
  });

  it("skips inherited enumerable props before allowlist filtering", () => {
    const props = Object.assign(Object.create({ appearance: "inherited" }), {
      disabled: false,
    }) as Record<string, unknown>;
    const registry = createWidgetTypeRegistry([
      [
        "card",
        {
          tag: "lr-card",
          interaction: "none",
          props: { appearance: "string", disabled: "boolean" },
        },
      ],
    ]);
    const resolved = resolveTree({ type: "card", props }, ctx(registry));

    expect(resolvedElement(resolved).props).to.deep.equal({ disabled: false });
  });

  it("bounds depth and node count", () => {
    let deep: LyraWidgetNode = { type: "row" };
    for (let index = 0; index < 40; index++) {
      deep = { type: "row", children: [deep] };
    }
    const depthWarnings: string[] = [];
    expect(resolveTree(deep, ctx(createWidgetTypeRegistry(), depthWarnings))).to
      .not.be.null;
    expect(depthWarnings.some((warning) => warning.includes("depth"))).to.equal(
      true
    );

    const nodeWarnings: string[] = [];
    const wide: LyraWidgetNode = {
      type: "row",
      children: Array.from({ length: WIDGET_MAX_NODES + 10 }, () => ({
        type: "row",
      })),
    };
    const resolved = resolveTree(
      wide,
      ctx(createWidgetTypeRegistry(), nodeWarnings)
    );
    expect(resolvedElement(resolved).children.length).to.equal(WIDGET_MAX_NODES - 1);
    expect(
      nodeWarnings.some((warning) => warning.includes("node cap"))
    ).to.equal(true);
  });

  it("never dereferences a sibling outside the one shared node budget", () => {
    const children = Array.from(
      { length: WIDGET_MAX_NODES + 2 },
      () => ({ type: "row" } as LyraWidgetNode)
    );
    Object.defineProperty(children, WIDGET_MAX_NODES - 1, {
      configurable: true,
      get(): never {
        throw new Error("out-of-budget sibling was touched");
      },
    });
    const resolved = resolveTree({ type: "row", children }, ctx());
    expect(resolvedElement(resolved).children.length).to.equal(WIDGET_MAX_NODES - 1);
  });

  it("caps authored props before reading an out-of-budget getter", () => {
    const props: Record<string, unknown> = {};
    for (let index = 0; index < WIDGET_MAX_PROPS_PER_NODE; index++) {
      props[`disallowed${index}`] = index;
    }
    Object.defineProperty(props, `disallowed${WIDGET_MAX_PROPS_PER_NODE}`, {
      enumerable: true,
      get(): never {
        throw new Error("out-of-budget prop was touched");
      },
    });
    const warnings: string[] = [];
    const registry = createWidgetTypeRegistry([
      ["card", { tag: "lr-card", interaction: "none" }],
    ]);
    const resolved = resolveTree(
      { type: "card", props },
      ctx(registry, warnings)
    );
    expect(resolvedElement(resolved).props).to.deep.equal({});
    expect(warnings.some((warning) => warning.includes("prop cap"))).to.equal(
      true
    );
  });

  it("caps retained/emitted warnings and adds one aggregate suppression diagnostic", () => {
    const warnings: string[] = [];
    const context = ctx(createWidgetTypeRegistry(), warnings);
    resolveTree(
      {
        type: "row",
        children: Array.from(
          { length: WIDGET_MAX_WARNINGS * 3 },
          (_, index) => ({
            type: `unknown-${index}`,
          })
        ),
      },
      context
    );
    expect(context.warned.size).to.equal(WIDGET_MAX_WARNINGS + 1);
    expect(warnings).to.have.lengthOf(WIDGET_MAX_WARNINGS + 1);
    expect(warnings.at(-1)).to.include("suppressed further diagnostics");
  });

  it("propagates admitted throwing access so the host can emit one normalized render error", () => {
    const root = {
      get type(): never {
        throw "unreadable type";
      },
    };
    expect(() => resolveTree(root as LyraWidgetNode, ctx())).to.throw();
  });

  it("requires unique, nonempty authored ids", () => {
    const warnings: string[] = [];
    const resolved = resolveTree(
      {
        type: "row",
        children: [
          { type: "text", id: "duplicate", props: { value: "first" } },
          { type: "text", id: "duplicate", props: { value: "second" } },
        ],
      },
      ctx(createWidgetTypeRegistry(), warnings)
    );
    expect(resolved).to.be.null;
    expect(warnings.some((warning) => warning.includes("duplicate"))).to.equal(
      true
    );
    expect(resolveTree({ type: "text", id: "" } as LyraWidgetNode, ctx())).to.be
      .null;
  });

  it("publishes deterministic node ids, keys and paths", () => {
    const resolved = resolveTree(
      {
        type: "row",
        children: [
          { type: "text", id: "stable", props: { value: "first" } },
          { type: "text", props: { value: "second" } },
        ],
      },
      ctx()
    );
    expect(resolvedElement(resolved).children[0]).to.deep.include({
      nodeId: "stable",
      nodeKey: "id:stable",
      nodePath: "0.0",
    });
    expect(resolvedElement(resolved).children[1]).to.deep.include({
      nodeKey: "path:0.1",
      nodePath: "0.1",
    });
  });

  it("requires stable ids for bound and actionable nodes", () => {
    const registry = createWidgetTypeRegistry([
      [
        "button",
        {
          tag: "lr-button",
          interaction: "control",
          action: { event: "click" },
        },
      ],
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
    expect(() =>
      resolveTree({ type: "button", actionId: "submit" }, ctx(registry))
    ).to.throw(TypeError);
    expect(() =>
      resolveTree(
        { type: "field", props: { value: { $bind: "/name" } } },
        ctx(registry, [], { name: "Ada" })
      )
    ).to.throw(TypeError);
    expect(() =>
      resolveTree(
        { type: "text", props: { value: { $bind: "/name" } } },
        ctx(createWidgetTypeRegistry(), [], { name: "Ada" })
      )
    ).to.throw(TypeError);
  });

  it("uses explicit interaction metadata to reject every nested control", () => {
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
    const warnings: string[] = [];
    const resolved = resolveTree(
      {
        type: "outer",
        id: "outer",
        actionId: "save",
        children: [
          "Save",
          {
            type: "bound-input",
            id: "name",
            props: { value: { $bind: "/name", fallback: "" } },
          },
        ],
      },
      ctx(registry, warnings, { name: "Ada" })
    );
    expect(resolvedElement(resolved).children).to.have.lengthOf(1);
    expect(resolvedElement(resolved).children[0]?.kind).to.equal("text");
    expect(
      warnings.some((warning) => warning.includes("control descendant"))
    ).to.equal(true);

    const nested = resolveTree(
      {
        type: "outer",
        id: "outer-nested",
        actionId: "save",
        children: [
          {
            type: "row",
            children: [
              {
                type: "bound-input",
                id: "nested-name",
                props: { value: { $bind: "/name", fallback: "" } },
              },
            ],
          },
        ],
      },
      ctx(registry, [], { name: "Ada" })
    );
    expect(resolvedElement(nested).children).to.have.lengthOf(0);
  });

  it("wires action metadata only when actionId is authored", () => {
    const registry = createWidgetTypeRegistry([
      [
        "button",
        {
          tag: "lr-button",
          interaction: "control",
          action: { event: "click" },
        },
      ],
    ]);
    const active = resolveTree(
      { type: "button", id: "submit-button", actionId: "submit", payload: 3 },
      ctx(registry)
    );
    const inactive = resolveTree(
      { type: "button", id: "plain-button" },
      ctx(registry)
    );
    expect(active).to.deep.include({
      actionEvent: "click",
      actionId: "submit",
      payload: 3,
      interactive: true,
    });
    expect(resolvedElement(inactive).actionEvent).to.be.undefined;
    expect(resolvedElement(inactive).interactive).to.equal(true);
  });

  describe("canonical JSON Pointer binding reads", () => {
    it("accepts only canonical decimal spellings for array indices", () => {
      const state = ["zero", "one"];
      expect(readWidgetPointer(state, "/0")).to.equal("zero");
      expect(readWidgetPointer(state, "/1")).to.equal("one");
      for (const pointer of ["/", "/00", "/+0", "/0x0", "/0.0", "/-", "/-1"]) {
        expect(readWidgetPointer(state, pointer), pointer).to.be.undefined;
      }
    });

    it("retains standard escape decoding and rejects malformed escapes", () => {
      const state = { "a/b": { "m~n": "ok" }, "": "empty-key" };
      expect(readWidgetPointer(state, "/a~1b/m~0n")).to.equal("ok");
      expect(readWidgetPointer(state, "/")).to.equal("empty-key");
      expect(readWidgetPointer(state, "/a~2b")).to.be.undefined;
    });

    it("blocks prototype-chain segments without mutating Object.prototype", () => {
      expect(readWidgetPointer({}, "/__proto__/polluted")).to.be.undefined;
      expect(readWidgetPointer({ nested: {} }, "/nested/constructor/prototype"))
        .to.be.undefined;
      expect(({} as Record<string, unknown>)["polluted"]).to.be.undefined;
    });

    it("preserves explicit null rather than taking a binding fallback", () => {
      const resolved = resolveTree(
        {
          type: "text",
          id: "status",
          props: { value: { $bind: "/status", fallback: "fallback" } },
        },
        ctx(createWidgetTypeRegistry(), [], { status: null })
      );
      expect(resolvedElement(resolved).props).to.deep.equal({});
    });
  });

  it("resolves a builtin column and drops an unlisted row/col enum value", () => {
    const resolved = resolveTree(
      { type: "col", props: { gap: "xl", align: "center" } },
      ctx()
    );
    expect(resolved?.kind).to.equal("builtin-col");
    expect(resolvedElement(resolved).props).to.deep.equal({ align: "center" });
  });

  it("converts a numeric bound text value to a string", () => {
    const resolved = resolveTree({ type: "text", props: { value: 42 } }, ctx());
    expect(resolvedElement(resolved).props).to.deep.equal({ value: "42" });
  });

  it("drops a mapped prop whose resolved value does not match the allowlisted primitive type", () => {
    const warnings: string[] = [];
    const registry = createWidgetTypeRegistry([
      [
        "card",
        {
          tag: "lr-card",
          interaction: "none",
          props: { appearance: "string" },
        },
      ],
    ]);
    const resolved = resolveTree(
      { type: "card", props: { appearance: 42 } },
      ctx(registry, warnings)
    );
    expect(resolvedElement(resolved).props).to.deep.equal({});
    expect(warnings.some((warning) => warning.includes("mistyped"))).to.equal(
      true
    );
  });

  it("falls back to console.warn when the context supplies no warn callback", () => {
    const original = console.warn;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      calls.push(args);
    };
    try {
      const resolved = resolveTree(
        { type: "evil-widget" },
        {
          registry: createWidgetTypeRegistry(),
          bindingState: undefined,
          warned: new Set(),
        }
      );
      expect(resolved).to.be.null;
      expect(calls).to.have.lengthOf(1);
      expect(String(calls[0]?.[0])).to.include("evil-widget");
    } finally {
      console.warn = original;
    }
  });

  it("contains no raw HTML or browser-DOM creation path", async () => {
    const response = await fetch(new URL("./resolve.ts", import.meta.url));
    const rendererResponse = await fetch(
      new URL("./widget-renderer.class.ts", import.meta.url)
    );
    expect(response.ok && rendererResponse.ok).to.equal(true);
    const source = `${await response.text()}\n${await rendererResponse.text()}`;
    expect(source).to.not.include("innerHTML");
    expect(source).to.not.include("document.createElement");
  });
});

describe("string-length ceiling", () => {
  const overLong = (extra = 1_000): string =>
    "x".repeat(WIDGET_MAX_STRING_LENGTH + extra);

  it("truncates an over-long text child and reports it once through the warning channel", () => {
    const warnings: string[] = [];
    const resolved = resolveTree(
      { type: "row", children: [overLong(), overLong(5)] },
      ctx(createWidgetTypeRegistry(), warnings)
    );

    const texts = (resolved as { children: Array<{ text?: string }> }).children;
    expect(texts.map((child) => child.text?.length ?? -1)).to.deep.equal([
      WIDGET_MAX_STRING_LENGTH,
      WIDGET_MAX_STRING_LENGTH,
    ]);
    expect(
      warnings.filter((warning) => warning.includes("string cap"))
    ).to.have.lengthOf(1);
  });

  it("truncates an over-long allowlisted string prop and the built-in text value", () => {
    const registry = createWidgetTypeRegistry([
      [
        "card",
        {
          tag: "lr-card",
          interaction: "none",
          props: { appearance: "string" },
        },
      ],
    ]);
    const warnings: string[] = [];
    const resolved = resolveTree(
      {
        type: "col",
        children: [
          { type: "card", props: { appearance: overLong() } },
          { type: "text", props: { value: overLong() } },
        ],
      },
      ctx(registry, warnings)
    );

    const children = (
      resolved as { children: Array<{ props: Record<string, unknown> }> }
    ).children;
    expect((children[0]!.props["appearance"] as string).length).to.equal(
      WIDGET_MAX_STRING_LENGTH
    );
    expect((children[1]!.props["value"] as string).length).to.equal(
      WIDGET_MAX_STRING_LENGTH
    );
    expect(
      warnings.filter((warning) => warning.includes("string cap"))
    ).to.have.lengthOf(2);
  });

  it("truncates an over-long bound value and its fallback, not just literal props", () => {
    const registry = createWidgetTypeRegistry();
    const bound = resolveTree(
      {
        type: "text",
        id: "bound",
        props: { value: { $bind: "/label" } },
      } as unknown as LyraWidgetNode,
      ctx(registry, [], { label: overLong() })
    );
    expect(
      ((bound as { props: Record<string, unknown> }).props["value"] as string)
        .length
    ).to.equal(WIDGET_MAX_STRING_LENGTH);

    const fallback = resolveTree(
      {
        type: "text",
        id: "fallback",
        props: { value: { $bind: "/missing", fallback: overLong() } },
      } as unknown as LyraWidgetNode,
      ctx(registry, [], {})
    );
    expect(
      (
        (fallback as { props: Record<string, unknown> }).props[
          "value"
        ] as string
      ).length
    ).to.equal(WIDGET_MAX_STRING_LENGTH);
  });

  it("bounds strings in the createWidgetDocument snapshot too", () => {
    const document = createWidgetDocument({
      type: "row",
      props: { note: overLong() },
      children: [overLong()],
    });
    expect((document.root.props?.["note"] as string).length).to.equal(
      WIDGET_MAX_STRING_LENGTH
    );
    expect((document.root.children?.[0] as string).length).to.equal(
      WIDGET_MAX_STRING_LENGTH
    );
  });

  it("never splits a surrogate pair when truncating", () => {
    // Two code units per code point behind one leading BMP character, so the
    // cap index lands on a high surrogate and a naive slice would strand it.
    const astral = `a${"\u{1F600}".repeat(WIDGET_MAX_STRING_LENGTH)}`;
    const resolved = resolveTree({ type: "row", children: [astral] }, ctx());
    const text = (resolved as { children: Array<{ text: string }> })
      .children[0]!.text;
    expect(text.length).to.equal(WIDGET_MAX_STRING_LENGTH - 1);
    expect(text.codePointAt(text.length - 2)).to.equal(0x1f600);
    expect(
      [...text].slice(1).every((character) => character === "\u{1F600}")
    ).to.equal(true);
    expect([...text][0]).to.equal("a");
  });

  it("leaves a string at or below the cap byte-identical and unwarned", () => {
    const exact = "y".repeat(WIDGET_MAX_STRING_LENGTH);
    const warnings: string[] = [];
    const resolved = resolveTree(
      {
        type: "row",
        children: [exact, { type: "text", props: { value: "short" } }],
      },
      ctx(createWidgetTypeRegistry(), warnings)
    );
    const children = (
      resolved as {
        children: Array<{ text?: string; props?: Record<string, unknown> }>
      }
    ).children;
    expect(children[0]!.text).to.equal(exact);
    expect(children[1]!.props?.["value"]).to.equal("short");
    expect(warnings).to.have.lengthOf(0);

    const document = createWidgetDocument({
      type: "row",
      props: { note: exact },
      children: [exact],
    });
    expect(document.root.props?.["note"]).to.equal(exact);
    expect(document.root.children?.[0]).to.equal(exact);
  });
});

describe("resolver boundaries", () => {
  it("keeps an authored slot on a document node", () => {
    const document = createWidgetDocument({ type: "col", slot: "aside" });

    expect(document.root.slot).to.equal("aside");
    expect(createWidgetDocument({ type: "col" }).root.slot).to.equal(undefined);
  });

  it("resolves a container with an empty children list to an empty container", () => {
    const resolved = resolvedElement(
      resolveTree({ type: "row", children: [] }, ctx(createWidgetTypeRegistry(), []))
    );

    expect(resolved.kind).to.equal("builtin-row");
    expect(resolved.children).to.deep.equal([]);
  });

  it("sends the diagnostics ceiling summary through the development warning channel when no callback is supplied", async () => {
    const messages = await captureDevWarnings(() => {
      const context: ResolveContext = {
        registry: createWidgetTypeRegistry(),
        bindingState: {},
        warned: new Set(),
      };
      resolveTree(
        {
          type: "row",
          children: Array.from({ length: WIDGET_MAX_WARNINGS + 5 }, (_, index) => ({
            type: `unknown-${index}`,
          })),
        },
        context
      );
    });

    expect(messages).to.have.lengthOf(WIDGET_MAX_WARNINGS + 1);
    expect(messages.at(-1)).to.include("suppressed further diagnostics");
  });
});

describe('bound nullish state and non-finite numeric filtering', () => {
  const fieldRegistry = () =>
    createWidgetTypeRegistry([
      [
        'field',
        {
          tag: 'lr-input',
          props: { value: 'string', count: 'number' },
          interaction: 'control',
          bindings: {
            value: { event: 'lr-input' },
            count: { event: 'lr-change' },
          },
        },
      ],
    ]);

  it('requires a stable id for a bound mapped control even when bound state is absent or null', () => {
    const registry = fieldRegistry();
    for (const bindingState of [{}, { name: null }, { name: 42 }]) {
      expect(() =>
        resolveTree(
          { type: 'field', props: { value: { $bind: '/name' } } },
          ctx(registry, [], bindingState),
        ),
      ).to.throw(TypeError);
    }
  });

  it('retains mapped bindings without mistyped warnings for absent or null state, while warning on non-nullish mismatches', () => {
    const registry = fieldRegistry();
    for (const bindingState of [{}, { name: null }]) {
      const warnings: string[] = [];
      const resolved = resolvedElement(
        resolveTree(
          { type: 'field', id: 'name-field', props: { value: { $bind: '/name' } } },
          ctx(registry, warnings, bindingState),
        ),
      );
      expect(warnings).to.deep.equal([]);
      expect(resolved.props).to.deep.equal({});
      expect(resolved.bindings).to.deep.equal([
        { prop: 'value', path: '/name', event: 'lr-input' },
      ]);
    }

    const mismatchWarnings: string[] = [];
    const mismatched = resolvedElement(
      resolveTree(
        { type: 'field', id: 'name-field', props: { value: { $bind: '/name' } } },
        ctx(registry, mismatchWarnings, { name: 42 }),
      ),
    );
    expect(mismatchWarnings.some((warning) => warning.includes('mistyped'))).to.equal(true);
    expect(mismatched.props).to.deep.equal({});
    expect(mismatched.bindings).to.deep.equal([
      { prop: 'value', path: '/name', event: 'lr-input' },
    ]);
  });

  it('rejects non-finite numbers in mapped number props (literal and bound) while retaining bindings', () => {
    const registry = fieldRegistry();
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const literalWarnings: string[] = [];
      const literal = resolvedElement(
        resolveTree(
          { type: 'field', id: 'count-literal', props: { count: bad } },
          ctx(registry, literalWarnings),
        ),
      );
      expect(literal.props).to.deep.equal({});
      expect(literalWarnings.some((warning) => warning.includes('mistyped'))).to.equal(true);

      const boundWarnings: string[] = [];
      const bound = resolvedElement(
        resolveTree(
          { type: 'field', id: 'count-bound', props: { count: { $bind: '/count' } } },
          ctx(registry, boundWarnings, { count: bad }),
        ),
      );
      expect(bound.props).to.deep.equal({});
      expect(bound.bindings).to.deep.equal([
        { prop: 'count', path: '/count', event: 'lr-change' },
      ]);
      expect(boundWarnings.some((warning) => warning.includes('mistyped'))).to.equal(true);
    }

    const validWarnings: string[] = [];
    const valid = resolvedElement(
      resolveTree(
        { type: 'field', id: 'count-ok', props: { count: 0 } },
        ctx(registry, validWarnings),
      ),
    );
    expect(valid.props).to.deep.equal({ count: 0 });
    expect(validWarnings).to.deep.equal([]);
  });

  it('drops non-finite numbers from built-in text value (literal and bound)', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const literal = resolvedElement(
        resolveTree({ type: 'text', props: { value: bad } }, ctx()),
      );
      expect(literal.props).to.deep.equal({});

      const bound = resolvedElement(
        resolveTree(
          { type: 'text', id: 'metric', props: { value: { $bind: '/metric' } } },
          ctx(createWidgetTypeRegistry(), [], { metric: bad }),
        ),
      );
      expect(bound.props).to.deep.equal({});
      expect(bound.bindings).to.deep.equal([{ prop: 'value', path: '/metric' }]);
    }

    const finite = resolvedElement(
      resolveTree(
        { type: 'text', id: 'metric-ok', props: { value: { $bind: '/metric' } } },
        ctx(createWidgetTypeRegistry(), [], { metric: 0 }),
      ),
    );
    expect(finite.props).to.deep.equal({ value: '0' });
  });
});
