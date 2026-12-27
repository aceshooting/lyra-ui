import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

import { parseProgram } from "./lib/ast.mjs";
import { collectEventMaps, generateEventClassSource, generateEventTypeSource, windowEventMapNames } from "./generate-event-types.mjs";

/** Collapses `docComment()`'s `\n * ` line-continuations so an assertion doesn't depend on the
 *  greedy-width-wrap point. */
function flattenDocComments(source) {
  return source.replace(/\n \* /g, " ");
}

const manifest = {
  schemaVersion: "1.0.0",
  modules: [
    {
      path: "src/components/base/base.class.ts",
      declarations: [
        {
          name: "LyraBase",
          customElement: true,
          tagName: "lr-base",
          events: [{ name: "lr-open" }],
        },
      ],
    },
    {
      path: "src/components/child/child.class.ts",
      declarations: [
        {
          name: "LyraChild",
          customElement: true,
          tagName: "lr-child",
          superclass: {
            name: "LyraBase",
            module: "/src/components/base/base.class.js",
          },
        },
      ],
    },
  ],
};

test("emitter documentation comes from every effective manifest contract", () => {
  const source = generateEventTypeSource({
    prefix: "lr",
    manifest,
    maps: [
      {
        name: "LyraBaseEventMap",
        specifier: "./components/base/base.class.js",
        events: ["lr-open"],
      },
    ],
  });

  // Doc comments are greedy-width-wrapped, so match against the flattened prose (`\n * ` line
  // continuations collapsed to a space) rather than assuming a wrap point.
  assert.match(
    flattenDocComments(source),
    /`lr-open` — dispatched by 2 components: `<lr-base>`, `<lr-child>`; detail `LyraBaseEventMap\['lr-open'\]`\./
  );
  assert.match(
    source,
    /export type LyraOpenEvent = LyraBaseEventMap\['lr-open'\];/
  );
  assert.doesNotMatch(source, /LyraChildEventMap\['lr-open'\]/);
});

test("a multi-owner event documents a union detail type", () => {
  const source = generateEventTypeSource({
    prefix: "lr",
    manifest,
    maps: [
      {
        name: "LyraBaseEventMap",
        specifier: "./components/base/base.class.js",
        events: ["lr-open"],
      },
      {
        name: "LyraChildEventMap",
        specifier: "./components/child/child.class.js",
        events: ["lr-open"],
      },
    ],
  });

  assert.match(
    flattenDocComments(source),
    /`lr-open` — dispatched by 2 components: `<lr-base>`, `<lr-child>`; detail union of 2, e\.g\. `LyraBaseEventMap\['lr-open'\]`\./
  );
  assert.match(
    source,
    /export type LyraOpenEvent =\n {2}\| LyraBaseEventMap\['lr-open'\]\n {2}\| LyraChildEventMap\['lr-open'\];/
  );
});

test("generation fails closed when an effective manifest event has no typed owner", () => {
  assert.throws(
    () => generateEventTypeSource({ prefix: "lr", manifest, maps: [] }),
    /no Lyra\*EventMap declares/
  );
});

test("generation fails closed on prose-only bubbling declarations and missing per-component EventMap entries", () => {
  const proseManifest = {
    schemaVersion: "1.0.0",
    modules: [
      {
        path: "src/components/overlays/help/help.class.ts",
        declarations: [
          {
            name: "LyraHelp",
            customElement: true,
            tagName: "lr-help",
            description: "Inline help trigger. Bubbles `lr-show` and `lr-hide` from its popover.",
            events: [],
          },
        ],
      },
    ],
  };
  assert.throws(
    () => generateEventTypeSource({
      prefix: "lr",
      manifest: proseManifest,
      maps: [{ name: "LyraPopoverEventMap", specifier: "./popover.js", events: ["lr-show", "lr-hide"] }],
    }),
    /descriptions claim bubbled event\(s\) without declaring them/,
  );

  const missingOwnManifest = {
    schemaVersion: "1.0.0",
    modules: [
      {
        path: "src/components/overlays/help/help.class.ts",
        declarations: [
          {
            name: "LyraHelp",
            customElement: true,
            tagName: "lr-help",
            events: [{ name: "lr-show" }, { name: "lr-hide" }],
          },
        ],
      },
    ],
  };
  assert.throws(
    () => generateEventTypeSource({
      prefix: "lr",
      manifest: missingOwnManifest,
      maps: [
        { name: "LyraPopoverEventMap", specifier: "./popover.js", events: ["lr-show", "lr-hide"] },
        { name: "LyraHelpEventMap", specifier: "./help.js", events: ["lr-show"] },
      ],
    }),
    /lr-help#lr-hide \(missing from LyraHelpEventMap\)/,
  );
});

test("free-function event maps contribute aliases and normal global listener types", () => {
  const source = generateEventTypeSource({
    prefix: "lr",
    manifest: { schemaVersion: "1.0.0", modules: [] },
    maps: [
      {
        name: "AutoloaderEventMap",
        specifier: "./autoloader.js",
        events: ["lr-autoload-loaded", "lr-autoload-traversal-error"],
      },
    ],
  });

  assert.match(source, /import type \{ AutoloaderEventMap \} from '\.\/autoloader\.js';/);
  assert.match(
    source,
    /export type LyraAutoloadTraversalErrorEvent = AutoloaderEventMap\['lr-autoload-traversal-error'\];/,
  );
  assert.match(source, /'lr-autoload-loaded': LyraAutoloadLoadedEvent;/);
});

test("the production source census enrolls the free-function autoloader map", () => {
  const autoloader = collectEventMaps().find(({ name }) => name === "AutoloaderEventMap");
  assert.deepEqual(autoloader, {
    name: "AutoloaderEventMap",
    specifier: "./autoloader.js",
    events: [
      "lr-autoload-preload",
      "lr-autoload-loaded",
      "lr-autoload-error",
      "lr-autoload-traversal-error",
    ],
  });
});

test("a consumer that imports one event class does not retain the others", async () => {
  const require = createRequire(import.meta.url);
  const esbuild = createRequire(require.resolve("@web/dev-server-esbuild"))("esbuild");
  const source = generateEventClassSource({
    prefix: "lr",
    maps: [{ name: "Map", specifier: "./map.js", events: ["lr-open", "lr-close", "lr-row-select"] }],
  });
  assert.match(source, /static override get eventName\(\): 'lr-open' \{ return 'lr-open'; \}/);
  // The published build compiles class fields to assignments, then folds the syntax.
  const compiled = await esbuild.transform(source, {
    loader: "ts", format: "esm", target: "es2022", minifySyntax: true,
    tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } },
  });
  const bundled = await esbuild.build({
    stdin: { contents: "export { LyraOpenEvent } from 'classes';" },
    bundle: true, write: false, format: "esm", minifySyntax: true,
    plugins: [{ name: "classes", setup(build) {
      build.onResolve({ filter: /.*/ }, ({ path }) => ({ path, namespace: "fixture" }));
      build.onLoad({ filter: /^classes$/, namespace: "fixture" }, () => ({ contents: compiled.code }));
      build.onLoad({ filter: /lyra-event/, namespace: "fixture" }, () => ({
        contents: "export class LyraEvent { constructor(type) { this.type = type; } static get [Symbol.species]() { return this; } }",
      }));
    } }],
  });
  const text = bundled.outputFiles[0].text;
  assert.doesNotMatch(text, /lr-close|lr-row-select|LyraCloseEvent|LyraRowSelectEvent/);
  const { LyraOpenEvent } = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);
  assert.equal(LyraOpenEvent.eventName, "lr-open");
  assert.equal(new LyraOpenEvent().type, "lr-open");
});

test("event classes of window maps neither bubble nor are composed", () => {
  const program = parseProgram("theme.ts", `export interface LyraStyleEventMap { 'lr-look': CustomEvent<null> }
    declare global { interface WindowEventMap extends LyraStyleEventMap {} interface HTMLElementTagNameMap extends Other {} }`, { lang: "ts" });
  assert.deepEqual([...windowEventMapNames(program)], ["LyraStyleEventMap"]);
  assert.deepEqual(collectEventMaps().filter((map) => map.window).map((map) => map.name), ["LyraStyleEventMap"]);
  const source = flattenDocComments(generateEventClassSource({ prefix: "lr", maps: [
    { name: "LyraStyleEventMap", specifier: "./theme.js", events: ["lr-look", "lr-shared"], window: true },
    { name: "LyraBaseEventMap", specifier: "./base.js", events: ["lr-open", "lr-shared"] },
  ] }));
  assert.match(source, /super\('lr-look', detail, options, false\)/);
  assert.match(source, /super\('lr-open', detail, options\)/);
  assert.match(source, /super\('lr-shared', detail, options\)/, "a component dispatches it as well");
  assert.match(source, /dispatched on `window` and narrows `detail`. It does not bubble\./);
});
