import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { callArgumentSlices, literalDOMPartNames, renderedSource, renderSurfaceFor, staticPartValues } from "./manifest-render-reachability.mjs";

test("render reachability excludes stylesheets and unrelated sibling classes", () => {
  const sources = new Map([
    [
      "src/components/x/example/example.class.ts",
      `
        import { styles } from './example.styles.js';
        import { LyraChild } from './child.class.js';
        export class Example {
          static styles = styles;
          render() { return html\`<div part="owned"></div><lr-child></lr-child>\`; }
        }
      `,
    ],
    [
      "src/components/x/example/example.styles.ts",
      `export const styles = css\`[part~="phantom-style"] { color: red; }\`;`,
    ],
    [
      "src/components/x/example/child.class.ts",
      `export class LyraChild { render() { return html\`<div part="phantom-child"></div>\`; } }`,
    ],
  ]);

  const surface = renderSurfaceFor(
    "src/components/x/example/example.class.ts",
    sources
  );
  assert.match(surface, /part="owned"/);
  assert.doesNotMatch(surface, /phantom-style/);
  assert.doesNotMatch(surface, /phantom-child/);
});

test("render reachability follows an invoked render helper and a same-directory superclass", () => {
  const sources = new Map([
    [
      "src/components/x/example/example.class.ts",
      `
        import { BaseExample } from './base.js';
        import { renderShared } from './render-shared.js';
        export class Example extends BaseExample {
          render() { return html\`<section>\${renderShared()}</section>\`; }
        }
      `,
    ],
    [
      "src/components/x/example/base.ts",
      `export class BaseExample { renderBase() { return html\`<div part="base-owned"></div>\`; } }`,
    ],
    [
      "src/components/x/example/render-shared.ts",
      `export function renderShared() { return html\`<div part="helper-owned"></div>\`; }`,
    ],
  ]);

  const surface = renderSurfaceFor(
    "src/components/x/example/example.class.ts",
    sources
  );
  assert.match(surface, /base-owned/);
  assert.match(surface, /helper-owned/);
});

test("render reachability follows an invoked shared internal template", () => {
  const sources = new Map([
    ["src/components/x/example/example.class.ts", `
      import { renderChrome } from '../../../internal/chrome.js';
      export class Example { render() { return html\`\${renderChrome()}\`; } }
    `],
    ["src/internal/chrome.ts", `export function renderChrome() { return html\`<div part="shared-chrome"></div>\`; }`],
  ]);
  assert.match(renderSurfaceFor("src/components/x/example/example.class.ts", sources), /shared-chrome/);
});

test("render reachability follows a literal dynamic import inside an owned controller", () => {
  const sources = new Map([
    ["src/components/x/example/example.class.ts", `
      import { LazyController } from './lazy.js';
      export class Example {
        // @renderController LazyController
        controller = new LazyController(this);
      }
    `],
    ["src/components/x/example/lazy.ts", `
      export class LazyController {
        constructor(host: HTMLElement) { void import('./paint.js'); }
      }
    `],
    ["src/components/x/example/paint.ts", `export function paint() { el.setAttribute('part', 'lazy-owned'); }`],
    ["src/components/x/example/unrelated.ts", `export function paint() { el.setAttribute('part', 'phantom-lazy'); }`],
  ]);
  const surface = renderSurfaceFor("src/components/x/example/example.class.ts", sources);
  assert.match(surface, /lazy-owned/);
  assert.doesNotMatch(surface, /phantom-lazy/);
});

test("render reachability excludes a component's unrelated lazy child import", () => {
  const sources = new Map([
    ["src/components/x/example/example.class.ts", `
      export class Example {
        render() { return html\`<div part="owned"></div>\`; }
        loadChild() { return import('./child.js'); }
      }
    `],
    ["src/components/x/example/child.ts", `
      export class Child { render() { return html\`<div part="child-only"></div>\`; } }
    `],
  ]);
  const surface = renderSurfaceFor("src/components/x/example/example.class.ts", sources);
  assert.match(surface, /part="owned"/);
  assert.doesNotMatch(surface, /child-only/);
});

test("render reachability terminates same-directory helper cycles", () => {
  const sources = new Map([
    [
      "src/components/x/example/example.class.ts",
      `import { renderA } from './a.js'; export class Example { render() { return renderA(); } }`,
    ],
    [
      "src/components/x/example/a.ts",
      `import { renderB } from './b.js'; export function renderA() { return renderB(); }`,
    ],
    [
      "src/components/x/example/b.ts",
      `import { renderA } from './a.js'; export function renderB() { return renderA(); }`,
    ],
  ]);
  assert.match(
    renderSurfaceFor("src/components/x/example/example.class.ts", sources),
    /renderB/
  );
});

test("render reachability follows an annotated controller constructed for this host", () => {
  const sources = new Map([
    ["src/example.ts", `
      import { SurfaceController as PaintController } from './controller.js';
      export class Example {
        // @renderController PaintController
        private controller = new PaintController(this);
      }
    `],
    ["src/controller.ts", `
      export class SurfaceController {
        constructor(private host: HTMLElement) {}
        paint() { const overlay = document.createElement('div'); overlay.setAttribute('part', 'controller-owned'); this.host.append(overlay); }
      }
    `],
  ]);
  assert.match(renderSurfaceFor("src/example.ts", sources), /controller-owned/);
});

for (const [name, component] of [
  ["unannotated constructor", `import { Controller } from './controller.js'; class Example { c = new Controller(this); }`],
  ["unused annotation", `import { Controller } from './controller.js'; // @renderController Controller\nclass Example {}`],
  ["unmatched import alias", `import { Controller as Alias } from './controller.js'; // @renderController Controller\nclass Example { c = new Alias(this); }`],
  ["another host", `import { Controller } from './controller.js'; // @renderController Controller\nclass Example { c = new Controller(otherHost); }`],
  ["type-only import", `import type { Controller } from './controller.js'; // @renderController Controller\nclass Example { c = new Controller(this); }`],
  ["type-only specifier", `import { type Controller } from './controller.js'; // @renderController Controller\nclass Example { c = new Controller(this); }`],
  ["annotation inside a string", `import { Controller } from './controller.js'; class Example { note = '@renderController Controller'; c = new Controller(this); }`],
  ["annotation inside a template", `import { Controller } from './controller.js'; class Example { note = \`@renderController Controller\`; c = new Controller(this); }`],
  ["constructor inside a string", `import { Controller } from './controller.js'; // @renderController Controller\nclass Example { note = 'new Controller(this)'; }`],
  ["stylesheet controller", `import { Controller } from './controller.styles.js'; // @renderController Controller\nclass Example { c = new Controller(this); }`],
]) {
  test(`render reachability excludes ${name}`, () => {
    const sources = new Map([
      ["src/example.ts", component],
      ["src/controller.ts", `export class Controller { paint() { return html\`<div part="phantom-controller"></div>\`; } }`],
      ["src/controller.styles.ts", `export class Controller { paint() { return html\`<div part="phantom-controller"></div>\`; } }`],
    ]);
    assert.doesNotMatch(renderSurfaceFor("src/example.ts", sources), /phantom-controller/);
  });
}

test("render reachability follows an invoked exported view with a markup body", () => {
  const sources = new Map([
    ["src/example.ts", `import { hierarchySourceView } from './view.js'; class Example { render() { return hierarchySourceView(); } }`],
    ["src/view.ts", `export function hierarchySourceView() { return html\`<div part="view-owned"></div>\`; }`],
  ]);
  assert.match(renderSurfaceFor("src/example.ts", sources), /view-owned/);
});

for (const [name, component, helper] of [
  ["uninvoked view", `import { hierarchySourceView } from './view.js'; class Example {}`, `export function hierarchySourceView() { return html\`<div part="phantom-view"></div>\`; }`],
  ["type-only view", `import type { hierarchySourceView } from './view.js'; class Example { render() { return hierarchySourceView(); } }`, `export function hierarchySourceView() { return html\`<div part="phantom-view"></div>\`; }`],
  ["comment-only call", `import { hierarchySourceView } from './view.js'; /* hierarchySourceView() */ class Example {}`, `export function hierarchySourceView() { return html\`<div part="phantom-view"></div>\`; }`],
  ["string-only markup", `import { hierarchySourceView } from './view.js'; hierarchySourceView();`, `export function hierarchySourceView() { return 'html\`<div part="phantom-view"></div>\`'; }`],
  ["stylesheet-only body", `import { hierarchySourceView } from './view.js'; hierarchySourceView();`, `export function hierarchySourceView() { return css\`[part="phantom-view"] {}\`; }`],
  ["unrelated exported template", `import { dataView } from './view.js'; dataView();`, `export function dataView() { return []; } export function otherView() { return html\`<div part="phantom-view"></div>\`; }`],
]) {
  test(`render reachability excludes ${name}`, () => {
    const sources = new Map([["src/example.ts", component], ["src/view.ts", helper]]);
    assert.doesNotMatch(renderSurfaceFor("src/example.ts", sources), /phantom-view/);
  });
}

const lazyFactoryComponent = `
  import type { Spatial as SpatialType } from './spatial.js';
  // @renderController SpatialType
  class Example {
    load() { return import('./spatial.js'); }
    ensure() { return this.load().then(({ Spatial: Loaded }) => this.create(Loaded)); }
    create(Ctor: typeof SpatialType) { return new Ctor(this); }
  }
`;
const lazyFactorySources = component => new Map([
  ["src/example.ts", component],
  ["src/spatial.ts", `export class Spatial { render() { return html\`<div part="lazy-factory-owned"></div>\`; } }`],
  ["src/other.ts", `export class Other { render() { return html\`<div part="unrelated-lazy"></div>\`; } }`],
]);

test("lazy controller reachability follows private methods and distinguishes public names", () => {
  const component = lazyFactoryComponent.replace(/\b(load|ensure|create)\(/g, '#$1(');
  const surface = source => renderSurfaceFor("src/example.ts", lazyFactorySources(source));
  assert.match(surface(component), /lazy-factory-owned/);
  assert.doesNotMatch(surface(component.replace('this.#create', 'this.create')), /lazy-factory-owned/);
  assert.doesNotMatch(surface(component.replace('this.#load', 'this.load')), /lazy-factory-owned/);
});

test("render reachability follows an annotated literal lazy controller through a typed host factory", () => {
  const surface = renderSurfaceFor("src/example.ts", lazyFactorySources(lazyFactoryComponent));
  assert.match(surface, /lazy-factory-owned/);
  assert.doesNotMatch(surface, /unrelated-lazy/);
});

for (const [name, component] of [
  ["missing annotation", lazyFactoryComponent.replace('// @renderController SpatialType', '')],
  ["string annotation", lazyFactoryComponent.replace('// @renderController SpatialType', `const note = '@renderController SpatialType';`)],
  ["string import", lazyFactoryComponent.replace(`return import('./spatial.js')`, `return "import('./spatial.js')"`)],
  ["wrong lazy module", lazyFactoryComponent.replace(`return import('./spatial.js')`, `return import('./other.js')`)],
  ["wrong factory type", lazyFactoryComponent.replace('Ctor: typeof SpatialType', 'Ctor: typeof Other')],
  ["wrong export", lazyFactoryComponent.replace('Spatial: Loaded', 'Other: Loaded')],
  ["wrong constructor", lazyFactoryComponent.replace('new Ctor(this)', 'new Other(this)')],
  ["another host", lazyFactoryComponent.replace('new Ctor(this)', 'new Ctor(otherHost)')],
  ["unused factory", lazyFactoryComponent.replace('this.create(Loaded)', 'Loaded')],
  ["wrong factory argument", lazyFactoryComponent.replace('this.create(Loaded)', 'this.create(Other)')],
  ["factory from another class", lazyFactoryComponent.replace('create(Ctor: typeof SpatialType)', '} class Other { create(Ctor: typeof SpatialType)')],
]) {
  test(`render reachability excludes lazy ${name}`, () => {
    assert.doesNotMatch(renderSurfaceFor("src/example.ts", lazyFactorySources(component)), /lazy-factory-owned/);
  });
}

for (const [name, component] of [
  ["callback without lexical this", lazyFactoryComponent.replace('({ Spatial: Loaded }) => this.create(Loaded)', 'function ({ Spatial: Loaded }) { return this.create(Loaded); }')],
  ["nested unbound factory construction", lazyFactoryComponent.replace('return new Ctor(this)', 'return function () { return new Ctor(this); }')],
  ["shadowed callback binding", lazyFactoryComponent.replace('this.create(Loaded)', '(() => { const Loaded = Other; return this.create(Loaded); })()')],
  ["shadowed factory parameter", lazyFactoryComponent.replace('return new Ctor(this)', '{ const Ctor = Other; return new Ctor(this); }')],
]) {
  test(`render reachability rejects lazy ${name}`, () => {
    assert.doesNotMatch(renderSurfaceFor("src/example.ts", lazyFactorySources(component)), /lazy-factory-owned/);
  });
}

test("render reachability rejects a shadowed imported view call", () => {
  const sources = new Map([
    ["src/example.ts", `import { dataView } from './view.js'; class Example { render(dataView) { return dataView(); } }`],
    ["src/view.ts", `export function dataView() { return html\`<div part="phantom-view"></div>\`; }`],
  ]);
  assert.doesNotMatch(renderSurfaceFor("src/example.ts", sources), /phantom-view/);
});

for (const [name, component] of [
  ["reassigned factory parameter", lazyFactoryComponent.replace('return new Ctor(this)', 'Ctor = Other; return new Ctor(this)')],
  ["reassigned callback binding", lazyFactoryComponent.replace('({ Spatial: Loaded }) => this.create(Loaded)', '({ Spatial: Loaded }) => { Loaded = Other; return this.create(Loaded); }')],
]) {
  test(`render reachability rejects lazy ${name}`, () => {
    assert.doesNotMatch(renderSurfaceFor("src/example.ts", lazyFactorySources(component)), /lazy-factory-owned/);
  });
}

test("render reachability rejects a helper whose only markup is in an uninvoked nested function", () => {
  const sources = new Map([
    ["src/example.ts", `import { dataView } from './view.js'; dataView();`],
    ["src/view.ts", `export function dataView() { function unused() { return html\`<div part="phantom-nested"></div>\`; } return []; }`],
  ]);
  assert.doesNotMatch(renderSurfaceFor("src/example.ts", sources), /phantom-nested/);
});

for (const [name, body] of [
  ["module block", `{ const dataView = () => []; dataView(); }`],
  ["destructured block", `{ const { dataView } = other; dataView(); }`],
  ["catch parameter", `try {} catch (dataView) { dataView(); }`],
  ["for initializer", `for (let dataView = other; condition; ) dataView();`],
  ["for-of binding", `for (const dataView of others) dataView();`],
  ["switch binding", `switch (value) { case 0: const dataView = other; dataView(); }`],
]) {
  test(`render reachability rejects imported view shadowing in a ${name}`, () => {
    const sources = new Map([
      ["src/example.ts", `import { dataView } from './view.js'; ${body}`],
      ["src/view.ts", `export function dataView() { return html\`<div part="phantom-scoped"></div>\`; }`],
    ]);
    assert.doesNotMatch(renderSurfaceFor("src/example.ts", sources), /phantom-scoped/);
  });
}

test("render reachability keeps an imported call outside a shadowing block", () => {
  const sources = new Map([
    ["src/example.ts", `import { dataView } from './view.js'; { const dataView = other; dataView(); } dataView();`],
    ["src/view.ts", `export function dataView() { return html\`<div part="scoped-owned"></div>\`; }`],
  ]);
  assert.match(renderSurfaceFor("src/example.ts", sources), /scoped-owned/);
});

test("literal DOM part sinks include add arguments and only the toggle token", () => {
  assert.deepEqual([...literalDOMPartNames(`
    element.part.add('corner', 'control');
    element.part.toggle('expanded', condition ? 'not-a-token' : 'also-not-a-token');
  `)].sort(), ['control', 'corner', 'expanded']);
});

test("literal DOM part sinks exclude text, other token lists and computed names", () => {
  assert.deepEqual([...literalDOMPartNames(`
    // element.part.add('comment-only');
    const note = "element.part.toggle('string-only')";
    element.classList.add('class-only');
    element.part.remove('removed-only');
    element.part.contains('queried-only');
    element.part.add(prefix + '-dynamic');
    element.part.toggle(name, true);
    element.part.toggle('never-present', false);
    element['part'].add('computed-property');
  `)], []);
});

test("DOM parts from finite tuple loops require the destructured value to reach the sink", () => {
  assert.deepEqual([...literalDOMPartNames(`
    const rows = [['selector', 'button'], ['other', 'icon']];
    const unused = [['unused', 'phantom']];
    for (const [selector, token] of rows) {
      element.part.add(token);
      for (const [state, detail] of [['busy', 'spinner']] as const) {
        element.part.toggle(detail, active(state));
      }
    }
    for (const [key, token] of unused) element.classList.add(token);
    for (const [key, token] of unused) { { const token = other; element.part.add(token); } }
    for (const [key, token] of unused) element.part.toggle(token, false);
    element.part.add(token);
  `)].sort(), ['button', 'icon', 'spinner']);
});

test("DOM part tables must refer to the unshadowed module binding", () => {
  assert.deepEqual([...literalDOMPartNames(`
    const rows = [['match', 'phantom']];
    function render(rows) {
      for (const [selector, token] of rows) element.part.add(token);
    }
    {
      const rows = customRows();
      for (const [selector, token] of rows) element.part.toggle(token, true);
    }
  `)], []);
});

test("literal DOM part sinks fail closed on invalid source", () => {
  assert.deepEqual([...literalDOMPartNames("element.part.add('phantom'); function {")], []);
});

test("observer hosts expose the base part rendered by their slotted controller", () => {
  const controller = "src/internal/slotted-observer.ts";
  for (const name of ["intersection-observer", "mutation-observer", "resize-observer"]) {
    const host = `src/components/utility/${name}/${name}.class.ts`;
    const sources = new Map([host, controller].map(file => [
      file, readFileSync(new URL(`../${file}`, import.meta.url), "utf8"),
    ]));
    assert.match(renderSurfaceFor(host, sources), /<[\w-]+\s+[^>]*\bpart="base"/, name);
  }
});

test("map exposes its hover and layers controllers and forwards the coordinate menu surface", () => {
  const directory = "src/components/media/map";
  const host = `${directory}/map.class.ts`;
  const sources = new Map([host, `${directory}/map-hover-readout.ts`, `${directory}/map-layers-control.ts`,
    `${directory}/map-engine-session.ts`, `${directory}/map-presentation.ts`].map(file => [
    file, readFileSync(new URL(`../${file}`, import.meta.url), "utf8"),
  ]));
  const surface = renderSurfaceFor(host, sources);
  assert.match(surface, /<div\s+[^>]*\bpart="hover-readout"/);
  assert.match(surface, /<summary\s+part="layers-trigger"/);
  assert.match(surface, /<div\s+part="layers-panel"/);
  assert.ok(literalDOMPartNames(surface).has("layers-control"));
  assert.match(surface, /<lr-context-menu\s+[^>]*\bexportparts="popup:coordinate-menu-popup"/);
});

test("static part values come from rendered attributes only", () => {
  const values = staticPartValues(renderedSource(`
    // a collaborator renders part="line"
    /** and part="block" */
    const part = index;
    const box = root.querySelector('[part="selector"]');
    html\`<!-- part="markup" --><i part="double two"></i><i part='single'></i><i part=bare></i>
      <i data-part="data"></i><a href="https://x.test" part="after-url"></a>\`;
  `));
  assert.deepEqual(values, ["double two", "single", "bare", "after-url"]);
});

for (const [name, controller, expected] of [
  ["follows a named helper the controller calls through a shared loader", `paint() { return shared.loaded.drawOverlay(this.host); }`, true],
  ["excludes a named helper nothing calls", `paint() { return null; }`, false],
  ["excludes a called helper with no annotation", `paint() { return shared.loaded.otherOverlay(this.host); }`, false],
]) {
  test(`render reachability ${name}`, () => {
    const sources = new Map([
      ["src/example.ts", `import { Paint } from './paint.js';
        export class Example {
          // @renderController Paint
          private paint = new Paint(this);
        }`],
      ["src/paint.ts", `import { shared } from './loader.js';
        // @renderHelper drawOverlay from ./overlay.js
        export class Paint { ${controller} }`],
      ["src/loader.ts", `export const shared = lazy(() => import('./overlay.js'));`],
      ["src/overlay.ts", `export function drawOverlay() { return html\`<div part="overlay-owned"></div>\`; }
        export function otherOverlay() { return html\`<div part="overlay-owned"></div>\`; }`],
    ]);
    assert.equal(/overlay-owned/.test(renderSurfaceFor("src/example.ts", sources)), expected);
  });
}

for (const [name, controller, expected] of [
  ["follows a called entry of an imported loader table", "load() { return chunks.paint().then(mod => new mod.Runtime()); }", true],
  ["ignores an entry that is never called", "load() { return chunks.other(); }", false],
]) {
  test(`render reachability ${name}`, () => {
    const sources = new Map([
      ["src/example.ts", `import { Paint } from './paint.js';
        export class Example {
          // @renderController Paint
          private paint = new Paint(this);
        }`],
      ["src/paint.ts", `import { chunks } from './chunks.js';
        export class Paint { ${controller} }`],
      ["src/chunks.ts", `export const chunks = {
        paint: () => import('./paint-runtime.js'),
        other: () => import('./other-runtime.js'),
      };`],
      ["src/paint-runtime.ts", `export class Runtime { render() { return html\`<div part="chunk-owned"></div>\`; } }`],
      ["src/other-runtime.ts", `export const nothingHere = 1;`],
    ]);
    assert.equal(/chunk-owned/.test(renderSurfaceFor("src/example.ts", sources)), expected);
  });
}

test("render reachability follows an exported helper that delegates to a same-module template function", () => {
  const sources = new Map([
    ["src/example.ts", `import { buildAndRenderView } from './view.js';
      export class Example { render() { return buildAndRenderView(); } }`],
    ["src/view.ts", `function renderTemplate() { return html\`<div part="delegated-owned"></div>\`; }
      export function buildAndRenderView() { return renderTemplate(); }`],
  ]);
  assert.match(renderSurfaceFor("src/example.ts", sources), /delegated-owned/);
});

test("render reachability rejects a delegated helper whose template sibling is uncalled or shadowed", () => {
  const uncalled = new Map([
    ["src/example.ts", `import { buildData } from './view.js'; buildData();`],
    ["src/view.ts", `function renderUnused() { return html\`<div part="phantom-delegated"></div>\`; }
      export function buildData() { return []; }`],
  ]);
  assert.doesNotMatch(renderSurfaceFor("src/example.ts", uncalled), /phantom-delegated/);

  const shadowed = new Map([
    ["src/example.ts", `import { buildData } from './view.js'; buildData();`],
    ["src/view.ts", `function renderUnused() { return html\`<div part="phantom-delegated"></div>\`; }
      export function buildData(renderUnused: () => unknown) { return renderUnused(); }`],
  ]);
  assert.doesNotMatch(renderSurfaceFor("src/example.ts", shadowed), /phantom-delegated/);
});

const moduleLazyControllerComponent = `
  import type { HeaderController } from './header.js';
  type HeaderModule = typeof import('./header.js');
  let cached: HeaderModule | undefined;
  function loadHeader() { return import('./header.js').then((mod) => (cached = mod)); }
  export class Example {
    // @renderController HeaderController
    private createHeader(mod: HeaderModule) { return new mod.HeaderController(this); }
    ensure() { return cached ? this.createHeader(cached) : loadHeader().then((mod) => this.createHeader(mod)); }
  }
`;
const moduleLazySources = (component) => new Map([
  ["src/example.ts", component],
  ["src/header.ts", `export class HeaderController { paint() { el.setAttribute('part', 'module-lazy-owned'); } }`],
  ["src/other.ts", `export class HeaderController { paint() { el.setAttribute('part', 'unrelated-module-lazy'); } }`],
]);

test("render reachability follows an annotated module-cached lazy host controller", () => {
  const surface = renderSurfaceFor("src/example.ts", moduleLazySources(moduleLazyControllerComponent));
  assert.match(surface, /module-lazy-owned/);
  assert.doesNotMatch(surface, /unrelated-module-lazy/);
});

const siblingLoaderComponent = `
  import type { HeaderController } from './header.js';
  import { cached, loadHeader, type HeaderModule } from './loaders.js';
  export class Example {
    // @renderController HeaderController
    private createHeader(mod: HeaderModule) { return new mod.HeaderController(this); }
    ensure() { return cached ? this.createHeader(cached) : loadHeader().then((mod) => this.createHeader(mod)); }
  }
`;
const siblingLoaders = `
  export type HeaderModule = typeof import('./header.js');
  const loaders = { header: (): Promise<HeaderModule> => import('./header.js') };
  export let cached: HeaderModule | undefined;
  export function loadHeader() { return loaders.header().then((mod) => (cached = mod)); }
`;
const siblingLoaderSurface = (component, loaders) =>
  renderSurfaceFor("src/example.ts", moduleLazySources(component).set("src/loaders.ts", loaders));

test("render reachability follows a lazy host controller whose loader is in a sibling module", () => {
  const surface = siblingLoaderSurface(siblingLoaderComponent, siblingLoaders);
  assert.match(surface, /'module-lazy-owned'/);
  assert.doesNotMatch(surface, /unrelated-module-lazy/);
});

const footerLoader = `
  export function loadFooter() { return loaders.footer(); }
`;
const withFooter = siblingLoaders
  .replace("const loaders = {", "const loaders = { footer: () => import('./footer.js'),") + footerLoader;

for (const [name, loaders, extra] of [
  ["a type query over two lines", siblingLoaders.replace("typeof import(", "typeof\n    import(")],
  ["a separate type export", siblingLoaders.replace("export type HeaderModule", "type HeaderModule") + "export type { HeaderModule };"],
  ["a barrel module", "export { cached, loadHeader, type HeaderModule } from './loaders-inner.js';", siblingLoaders],
  ["a star export", "export * from './loaders-inner.js';", siblingLoaders],
  ["more loaders in one table", withFooter],
]) {
  test(`render reachability follows a sibling loader through ${name}`, () => {
    const sources = moduleLazySources(siblingLoaderComponent).set("src/loaders.ts", loaders);
    if (extra) sources.set("src/loaders-inner.ts", extra);
    assert.match(renderSurfaceFor("src/example.ts", sources), /'module-lazy-owned'/);
  });
}

for (const [name, component, loaders] of [
  ["missing annotation", siblingLoaderComponent.replace("// @renderController HeaderController", ""), siblingLoaders],
  ["uncalled loader", siblingLoaderComponent.replace("loadHeader().then", "later().then"), siblingLoaders],
  ["another module type", siblingLoaderComponent, siblingLoaders.replace("typeof import('./header.js')", "typeof import('./other.js')")],
  ["another dynamic import", siblingLoaderComponent, siblingLoaders.replace("=> import('./header.js')", "=> import('./other.js')")],
  ["uncalled factory", siblingLoaderComponent.replaceAll("this.createHeader(", "noop("), siblingLoaders],
  ["only another loader called", siblingLoaderComponent.replaceAll("loadHeader", "loadFooter"), withFooter],
  ["a syntax error", siblingLoaderComponent, `${siblingLoaders} const broken = ;`],
]) {
  test(`render reachability rejects a sibling loader with ${name}`, () => {
    assert.doesNotMatch(siblingLoaderSurface(component, loaders), /'module-lazy-owned'/);
  });
}

const loaderTable = "{ header: () => import('./header.js'), footer: () => import('./footer.js') }";
const headerType = "export type HeaderModule = typeof import('./header.js');";
const namespaceComponent = siblingLoaderComponent
  .replace("import { cached, loadHeader, type HeaderModule }", "import * as loading")
  .replace("mod: HeaderModule", "mod: loading.HeaderModule")
  .replace("cached ? this.createHeader(cached) : loadHeader()", "loading.loadHeader()");
const defaultComponent = siblingLoaderComponent
  .replace("{ cached, loadHeader, type HeaderModule }", "loadHeader, { cached, type HeaderModule }");
const loaderBody = (body, table = loaderTable) =>
  `${headerType} const loaders = ${table}; export let cached; export function loadHeader() { ${body} }`;
const importedTable = (imported, call) =>
  `${imported} ${headerType} export let cached; export function loadHeader() { return ${call}; }`;
const tableModule = `export const loaders = ${loaderTable}; export default loaders;`;

for (const [name, loaders, component = siblingLoaderComponent, table = tableModule] of [
  ["a literal computed entry", loaderBody("return loaders['header']();")],
  ["a computed entry that is not known", loaderBody("return loaders[kind]();")],
  ["a frozen table", loaderBody("return loaders.header();", `Object.freeze(${loaderTable})`)],
  ["a nested table", loaderBody("return loaders.lazy.header();", `{ lazy: ${loaderTable} }`)],
  ["a spread table", `const base = ${loaderTable}; ${loaderBody("return loaders.header();", "{ other: 1, ...base }")}`],
  ["an entry destructured in the loader", loaderBody("const { header } = loaders; return header();")],
  ["a catch parameter with another name", loaderBody("try { return loaders.header(); } catch (error) { report(error); }")],
  ["an imported table", importedTable("import { loaders } from './table.js';", "loaders.header()")],
  ["a default import of a table", importedTable("import table from './table.js';", "table.header()")],
  ["a namespace import of a table", importedTable("import * as tables from './table.js';", "tables.loaders.header()")],
  ["a namespace re-export of a table", importedTable("import { tables } from './index.js';", "tables.loaders.header()")],
  ["a value and a type with one name", `const HeaderModule = 1; ${headerType} export let cached;
    type loadHeader = () => Promise<HeaderModule>; export function loadHeader() { return import('./header.js'); }`],
  ["an overloaded loader", `${headerType} export let cached; export function loadHeader(): Promise<HeaderModule>;
    export function loadHeader(force?: boolean) { return import('./header.js'); }`],
  ["a destructured export", `${headerType} const loaders = ${loaderTable}; export let cached; export const { header: loadHeader } = loaders;`],
  ["a namespace import in the component", loaderBody("return loaders.header();"), namespaceComponent],
  ["a default function", `${headerType} export let cached; export default function () { return import('./header.js'); }`, defaultComponent],
  ["a default name", `${loaderBody("return loaders.header();")} export default loadHeader;`, defaultComponent],
  ["a table called by the component", `${headerType} export let cached; export const loadHeader = ${loaderTable};`,
    siblingLoaderComponent.replace("loadHeader().then", "loadHeader.header().then")],
]) {
  test(`render reachability follows a sibling loader through ${name}`, () => {
    const sources = moduleLazySources(component).set("src/loaders.ts", loaders).set("src/table.ts", table)
      .set("src/index.ts", "export * as tables from './table.js';");
    assert.match(renderSurfaceFor("src/example.ts", sources), /'module-lazy-owned'/);
  });
}

for (const [name, loaders, component = siblingLoaderComponent] of [
  ["a missing entry", loaderBody("return loaders.missing();")],
  ["another literal computed entry", loaderBody("return loaders['footer']();")],
  ["another entry of a frozen table", loaderBody("return loaders.footer();", `Object.freeze(${loaderTable})`)],
  ["another entry of a nested table", loaderBody("return loaders.lazy.footer();", `{ lazy: ${loaderTable} }`)],
  ["another entry of a spread table", `const base = ${loaderTable}; ${loaderBody("return loaders.footer();", "{ ...base }")}`],
  ["an entry that a later one replaces", loaderBody("return loaders.header();", `{ ...${loaderTable}, header: () => import('./footer.js') }`)],
  ["another entry destructured in the loader", loaderBody("const { footer } = loaders; return footer();")],
  ["another entry of an imported table", importedTable("import { loaders } from './table.js';", "loaders.footer()")],
  ["another entry of a default import", importedTable("import table from './table.js';", "table.footer()")],
  ["another entry of a namespace import", importedTable("import * as tables from './table.js';", "tables.loaders.footer()")],
  ["another destructured export", `${headerType} const loaders = ${loaderTable}; export let cached; export const { footer: loadHeader } = loaders;`],
  ["a shadowing catch parameter", loaderBody("try { return later(); } catch (loaders) { return loaders.header(); }")],
  ["a type-only import of the table", importedTable("import type { loaders } from './table.js';", "loaders.header()")],
  ["a table that refers to itself", loaderBody("return loaders.header();", "{ ...loaders }")],
  ["another export of a namespace import", `${loaderBody("return loaders.footer();")} export const other = loaders.header;`, namespaceComponent],
  ["a shadowed namespace import", loaderBody("return loaders.header();"), namespaceComponent.replace("ensure()", "ensure(loading)")],
  ["another entry called by the component", `${headerType} export let cached; export const loadHeader = ${loaderTable};`,
    siblingLoaderComponent.replace("loadHeader().then", "loadHeader.footer().then")],
]) {
  test(`render reachability rejects a sibling loader with ${name}`, () => {
    const sources = moduleLazySources(component).set("src/loaders.ts", loaders).set("src/table.ts", tableModule);
    assert.doesNotMatch(renderSurfaceFor("src/example.ts", sources), /'module-lazy-owned'/);
  });
}

for (const [name, component] of [
  ["missing annotation", moduleLazyControllerComponent.replace("// @renderController HeaderController", "")],
  ["wrong dynamic import", moduleLazyControllerComponent.replace("import('./header.js')", "import('./other.js')")],
  ["wrong module type", moduleLazyControllerComponent.replace("typeof import('./header.js')", "typeof import('./other.js')")],
  ["wrong host", moduleLazyControllerComponent.replace("new mod.HeaderController(this)", "new mod.HeaderController(otherHost)")],
  ["uncalled factory", moduleLazyControllerComponent.replaceAll("this.createHeader(", "noop(")],
  ["shadowed module parameter", moduleLazyControllerComponent.replace("return new mod.HeaderController(this);", "{ const mod = other; return new mod.HeaderController(this); }")],
]) {
  test(`render reachability rejects module-cached lazy controller with ${name}`, () => {
    assert.doesNotMatch(
      renderSurfaceFor("src/example.ts", moduleLazySources(component)),
      /module-lazy-owned/,
    );
  });
}

test("render reachability follows a verified mapFeatureLoader template helper and rejects uncalled or non-render ones", () => {
  const baseSources = (callerBody) => new Map([
    ["src/example.ts", `import { loadAnchorRuntime } from './loaders.js';
      export class Example { run() { ${callerBody} } }`],
    ["src/loaders.ts", `import { mapFeatureLoader } from './map-feature-loader-core.js';
      export const loadAnchorRuntime = mapFeatureLoader(() => import('./anchor.js'));`],
    ["src/anchor.ts", `export function renderAnchorClose() { return html\`<button part="anchor-close"></button>\`; }
      export function syncAnchor() { return html\`<div part="non-render-name"></div>\`; }
      export function renderDataOnly() { return 42; }`],
  ]);

  assert.match(
    renderSurfaceFor("src/example.ts", baseSources("const mod = loadAnchorRuntime.loaded; return mod?.renderAnchorClose();")),
    /part="anchor-close"/,
  );
  assert.doesNotMatch(
    renderSurfaceFor("src/example.ts", baseSources("const mod = loadAnchorRuntime.loaded; return mod?.syncAnchor();")),
    /anchor-close/,
  );
  assert.doesNotMatch(
    renderSurfaceFor("src/example.ts", baseSources("const mod = loadAnchorRuntime.loaded; return mod?.renderDataOnly();")),
    /anchor-close/,
  );
  assert.doesNotMatch(
    renderSurfaceFor("src/example.ts", baseSources("return loadAnchorRuntime();")),
    /anchor-close/,
  );
});

test("render reachability follows a mapFeatureLoader runtime factory and collaborator render* delegation", () => {
  const makeSources = (caller, rendererBase = "") => new Map([
    ["src/example.ts", caller],
    ["src/model.ts", `import { mapFeatureLoader } from './map-feature-loader-core.js';
      export const loadRuntime = mapFeatureLoader(() => import('./runtime.js'));`],
    ["src/runtime.ts", `import { Surface } from './surface.js';
      import { CanvasRenderer } from './renderer.js';
      export class Runtime {
        readonly surface: Surface;
        readonly renderer: CanvasRenderer;
        constructor() {
          this.surface = new Surface();
          this.renderer = new CanvasRenderer(this.surface);
        }
        renderCanvas() { return this.renderer.renderCanvas(); }
      }
      export function createRuntime() { return new Runtime(); }`],
    ["src/renderer.ts", `import type { Surface } from './surface.js';
      export class CanvasRenderer ${rendererBase} {
        constructor(private readonly surface: Surface) {}
        renderCanvas() {
          const { surface } = this;
          return html\`<div part="plot">\${surface.renderLegend()}</div>\`;
        }
      }`],
    ["src/surface.ts", `export class Surface {
      renderLegend() { return html\`<div part="legend"></div>\`; }
    }`],
  ]);

  const activeCaller = `import { loadRuntime } from './model.js';
    export class Example {
      #rt;
      getRuntime() { const mod = loadRuntime.loaded; return this.#rt = mod?.createRuntime(); }
      render() { return this.getRuntime()?.renderCanvas(); }
    }`;
  const surface = renderSurfaceFor("src/example.ts", makeSources(activeCaller));
  assert.match(surface, /part="plot"/);
  assert.match(surface, /part="legend"/);

  const neverRendered = activeCaller.replace("renderCanvas()", "update()");
  assert.doesNotMatch(renderSurfaceFor("src/example.ts", makeSources(neverRendered)), /part="plot"/);

  const customElementCollaborator = makeSources(activeCaller, "extends LyraElement");
  assert.doesNotMatch(renderSurfaceFor("src/example.ts", customElementCollaborator), /part="plot"/);
});

test("render reachability follows a lifecycle collaborator accessor returning a lazy render runtime", () => {
  const makeSources = (caller) => new Map([
    ["src/example.ts", caller],
    ["src/lifecycle.ts", `import { loadRuntime } from './model.js';
      export class LifecycleController {
        getRuntime() {
          const mod = loadRuntime.loaded;
          return mod ? mod.createRuntime() : undefined;
        }
      }`],
    ["src/model.ts", `import { mapFeatureLoader } from './map-feature-loader-core.js';
      export const loadRuntime = mapFeatureLoader(() => import('./runtime.js'));`],
    ["src/runtime.ts", `import { CanvasRenderer } from './renderer.js';
      export class Runtime {
        readonly renderer = new CanvasRenderer();
        renderCanvas() { return this.renderer.renderCanvas(); }
      }
      export function createRuntime() { return new Runtime(); }`],
    ["src/renderer.ts", `export class CanvasRenderer {
      renderCanvas() { return html\`<div part="lifecycle-plot"></div>\`; }
    }`],
  ]);

  const activeCaller = `import { LifecycleController } from './lifecycle.js';
    export class Example {
      private readonly lifecycle = this.#createLifecycle();
      #createLifecycle(): LifecycleController { return new LifecycleController(); }
      render() {
        const runtime = this.lifecycle.getRuntime();
        return runtime ? runtime.renderCanvas() : nothing;
      }
    }`;
  assert.match(renderSurfaceFor("src/example.ts", makeSources(activeCaller)), /part="lifecycle-plot"/);

  const neverRendered = activeCaller.replace("runtime.renderCanvas()", "runtime.update()");
  assert.doesNotMatch(renderSurfaceFor("src/example.ts", makeSources(neverRendered)), /part="lifecycle-plot"/);
});

test("callArgumentSlices preserves TypeScript generic type arguments containing commas", () => {
  const source = `
    export function renderError<T, K>(host: unknown) {
      return renderDataState(
        host as unknown as LyraElement<LyraTableEventMap<T, K>>,
        { loading: false, error: true },
        'error',
        'lr-retry-request',
      );
    }
  `;
  const calls = callArgumentSlices(source, "renderDataState");
  assert.equal(calls?.length, 1);
  assert.equal(calls[0].args.length, 4);
  assert.equal(calls[0].args[2], "'error'");
});

test("follows a collaborator whose template method is simply called render", () => {
  const surface = (call) => renderSurfaceFor("src/example.ts", new Map([
    ["src/example.ts", `import { Notices } from './notices.js';
      export class Example { private readonly notices = new Notices(); render() { return ${call}; } }`],
    ["src/notices.ts", `export class Notices { render() { return html\`<div part="notice"></div>\`; } }`],
  ]));
  assert.match(surface("this.notices.render()"), /part="notice"/);
  assert.doesNotMatch(surface("this.notices.clear()"), /part="notice"/);
});

test("a collaborator counts only the calls of the method that the render uses", () => {
  const surface = (members) => renderSurfaceFor("src/example.ts", new Map([
    ["src/example.ts", `import { Notices } from './notices.js';
      export class Example { notices = new Notices(); render() { return this.notices.render(); } }`],
    ["src/notices.ts", `import { Badge } from './badge.js';
      export class Notices { badge = new Badge(); ${members} }`],
    ["src/badge.ts", `import { html } from 'lit'; export class Badge { render() { return html\`<i part="notice"></i>\`; } }`],
  ]));
  assert.doesNotMatch(surface("render() { return null; } unused() { return this.badge.render(); }"), /part="notice"/);
  assert.match(surface("render() { return this.badge.render(); }"), /part="notice"/);
  assert.match(surface("render() { return this.body(); } body() { return this.badge.render(); }"), /part="notice"/);
});
